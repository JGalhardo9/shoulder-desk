"""Tarefas em segundo plano: verificação de SLA/tarefas agendadas e entrega de webhooks.

Rodam dentro da API (``JOBS_NA_API=true``, bom para o dev) ou num processo à parte
(``uv run python -m app.worker``). Em produção, com mais de um worker/servidor, use só o processo à parte.
"""

import asyncio
import logging

import app.api  # noqa: F401  (carrega os schemas na ordem certa; sem isso o import dos serviços é circular)
from app.db import SessionLocal
from app.services import sla as sla_servico, tarefas as tarefas_servico, webhooks as webhooks_servico

log = logging.getLogger("shoulderdesk.jobs")


async def verificar_sla_periodicamente(intervalo: float = 60) -> None:
    """A cada minuto: avisa/marca os SLAs e roda as tarefas agendadas cuja hora chegou."""
    def rodar() -> None:
        for verificar in (sla_servico.verificar_violacoes, tarefas_servico.executar_vencidas):
            try:  # uma falha não impede a outra verificação
                with SessionLocal() as db:
                    verificar(db)
            except Exception:
                log.exception("Falha em %s", verificar.__name__)

    while True:
        await asyncio.to_thread(rodar)
        await asyncio.sleep(intervalo)


async def entregar_webhooks_periodicamente(intervalo: float = 10) -> None:
    """A cada 10 segundos envia os webhooks da fila (e tenta de novo os que falharam)."""
    def rodar() -> None:
        with SessionLocal() as db:
            webhooks_servico.entregar_pendentes(db)

    while True:
        try:
            await asyncio.to_thread(rodar)
        except Exception:
            log.exception("Falha ao entregar webhooks")
        await asyncio.sleep(intervalo)


def iniciar() -> list[asyncio.Task]:
    """Cria as tarefas dos loops (precisa de um event loop rodando)."""
    return [asyncio.create_task(verificar_sla_periodicamente()),
            asyncio.create_task(entregar_webhooks_periodicamente())]


async def parar(tarefas: list[asyncio.Task]) -> None:
    for t in tarefas:
        t.cancel()
    await asyncio.gather(*tarefas, return_exceptions=True)
