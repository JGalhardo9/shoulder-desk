import asyncio
import logging
from contextlib import contextmanager

from app import jobs, worker


@contextmanager
def _sessao_falsa():
    yield object()


def test_worker_roda_os_loops_e_desliga_limpo(monkeypatch):
    chamadas = {"sla": 0, "tarefas": 0, "webhooks": 0}
    monkeypatch.setattr(jobs, "SessionLocal", _sessao_falsa)
    monkeypatch.setattr(jobs.sla_servico, "verificar_violacoes", lambda db: chamadas.__setitem__("sla", chamadas["sla"] + 1))
    monkeypatch.setattr(jobs.tarefas_servico, "executar_vencidas", lambda db: chamadas.__setitem__("tarefas", chamadas["tarefas"] + 1))
    monkeypatch.setattr(jobs.webhooks_servico, "entregar_pendentes", lambda db: chamadas.__setitem__("webhooks", chamadas["webhooks"] + 1))
    # loops rápidos para o teste
    original_sla, original_wh = jobs.verificar_sla_periodicamente, jobs.entregar_webhooks_periodicamente
    monkeypatch.setattr(jobs, "verificar_sla_periodicamente", lambda: original_sla(0.01))
    monkeypatch.setattr(jobs, "entregar_webhooks_periodicamente", lambda: original_wh(0.01))

    async def cenario():
        parar = asyncio.Event()
        tarefa = asyncio.create_task(worker.rodar(parar))
        await asyncio.sleep(0.2)
        assert not tarefa.done()  # ligado
        parar.set()
        await asyncio.wait_for(tarefa, timeout=2)  # desligou sem erro
        return tarefa

    tarefa = asyncio.run(cenario())
    assert tarefa.exception() is None
    assert all(n >= 2 for n in chamadas.values()), chamadas


def test_falha_num_loop_nao_derruba_o_worker(monkeypatch, caplog):
    monkeypatch.setattr(jobs, "SessionLocal", _sessao_falsa)

    def quebra(db):
        raise RuntimeError("boom")

    monkeypatch.setattr(jobs.webhooks_servico, "entregar_pendentes", quebra)

    async def cenario():
        t = asyncio.create_task(jobs.entregar_webhooks_periodicamente(0.01))
        await asyncio.sleep(0.1)
        vivo = not t.done()
        await jobs.parar([t])
        return vivo

    with caplog.at_level(logging.ERROR, logger="shoulderdesk"):
        assert asyncio.run(cenario())
    assert "Falha ao entregar webhooks" in caplog.text


def test_api_sem_jobs_quando_desligado(monkeypatch):
    from fastapi.testclient import TestClient

    from app import main

    iniciou = []
    monkeypatch.setattr(main.settings, "jobs_na_api", False)
    monkeypatch.setattr(main.jobs, "iniciar", lambda: iniciou.append(1) or [])
    monkeypatch.setattr(main.settings, "database_url", "sqlite://")
    monkeypatch.setattr(main, "SessionLocal", _sessao_falsa)
    monkeypatch.setattr(main, "engine", main.engine)
    monkeypatch.setattr(main.Base.metadata, "create_all", lambda e: None)
    monkeypatch.setattr(main.seed, "carregar", lambda db: True)
    monkeypatch.setattr(main, "configurar_logging", lambda *_: None)
    with TestClient(main.app):
        pass
    assert iniciou == []
