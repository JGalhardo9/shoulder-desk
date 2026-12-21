"""Tarefas agendadas: cadastro (só admin), execução, limite, lembrete sem repetir e histórico."""

from datetime import timedelta

from sqlalchemy.orm import Session

from app.models import Chamado, ChamadoLog, TarefaAgendada
from app.models.base import agora_utc
from app.services import tarefas as servico

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


def _id(client, rota, nome):
    return next(x["id"] for x in client.get(f"/api/{rota}", headers=ADMIN).json() if x["nome"] == nome)


def abrir_em_espera(client, engine, dias_parado=10, n=1):
    """Chamados em 'Aguardando Cliente' sem movimentação há ``dias_parado`` dias."""
    espera = _id(client, "status", "Aguardando Cliente")
    ids = []
    for _ in range(n):
        grupo = _id(client, "grupos", "Sistemas")  # a fila do operador 2
        r = client.post("/api/chamados", json={"assunto": "x", "descricao": "x", "grupo_id": grupo}, headers=LOJA)
        assert r.status_code == 201, r.text
        c = r.json()
        r = client.post(f"/api/chamados/{c['id']}/interacoes", json={"status_id": espera}, headers=OPERADOR)
        assert r.status_code == 201, r.text
        ids.append(c["id"])
    with Session(engine) as db:
        for id_ in ids:
            db.get(Chamado, id_).atualizado_em = agora_utc() - timedelta(days=dias_parado)
        db.commit()
    return ids


def tarefa(client, **extra):
    corpo = {"nome": "Fechar parados", "acao": "FECHAR", "dias_parado": 7,
             "status_id": _id(client, "status", "Aguardando Cliente"),
             "status_destino_id": _id(client, "status", "Resolvido"),
             "causa_id": client.get("/api/causas", headers=ADMIN).json()[0]["id"]} | extra
    r = client.post("/api/tarefas-agendadas", json=corpo, headers=ADMIN)
    assert r.status_code == 201, r.text
    return r.json()


def test_so_admin(client):
    assert client.get("/api/tarefas-agendadas", headers=OPERADOR).status_code == 403
    assert client.get("/api/tarefas-agendadas", headers=LOJA).status_code == 403
    assert client.get("/api/tarefas-agendadas", headers=ADMIN).status_code == 200


def test_validacoes(client):
    base = {"nome": "t", "acao": "FECHAR", "dias_parado": 3, "status_id": _id(client, "status", "Aguardando Cliente")}
    post = lambda **e: client.post("/api/tarefas-agendadas", json=base | e, headers=ADMIN).status_code  # noqa: E731
    assert post() == 422  # sem destino
    assert post(status_destino_id=_id(client, "status", "Aguardando Terceiros")) == 422  # destino não encerra
    assert post(status_destino_id=_id(client, "status", "Resolvido")) == 422  # finalizar sem causa
    assert post(acao="LEMBRETE", status_id=_id(client, "status", "Resolvido")) == 422  # parado em status encerrado
    assert post(acao="LEMBRETE", dias_parado=0) == 422
    assert post(acao="LEMBRETE", limite_por_execucao=501) == 422
    assert post(acao="LEMBRETE") == 201


def test_fechar_chamados_parados(client, engine):
    parado, = abrir_em_espera(client, engine, dias_parado=10)
    recente, = abrir_em_espera(client, engine, dias_parado=2)
    t = tarefa(client, mensagem="Sem retorno, encerrado.")
    r = client.post(f"/api/tarefas-agendadas/{t['id']}/executar", headers=ADMIN)
    assert r.status_code == 200, r.text
    assert r.json() == {"analisados": 1, "tratados": 1, "erros": 0}

    c = client.get(f"/api/chamados/{parado}", headers=OPERADOR).json()
    assert c["status"]["nome"] == "Resolvido"
    assert client.get(f"/api/chamados/{recente}", headers=OPERADOR).json()["status"]["nome"] == "Aguardando Cliente"
    with Session(engine) as db:
        logs = [(l.acao, l.usuario_id) for l in db.query(ChamadoLog).filter_by(chamado_id=parado)]
        assert ("TAREFA", None) in logs  # histórico do chamado, feito pelo sistema
    t2 = client.get(f"/api/tarefas-agendadas/{t['id']}", headers=ADMIN).json()
    assert t2["ultima_quantidade"] == 1 and t2["ultima_execucao_em"] and t2["proxima_execucao_em"]


def test_limite_por_execucao(client, engine):
    abrir_em_espera(client, engine, n=3)
    t = tarefa(client, limite_por_execucao=2)
    url = f"/api/tarefas-agendadas/{t['id']}/executar"
    assert client.post(url, headers=ADMIN).json()["tratados"] == 2
    assert client.post(url, headers=ADMIN).json()["tratados"] == 1
    assert client.post(url, headers=ADMIN).json()["tratados"] == 0


def test_lembrete_avisa_uma_vez(client, engine):
    c, = abrir_em_espera(client, engine)
    t = tarefa(client, acao="LEMBRETE", nome="Lembrar", status_destino_id=None, causa_id=None)
    url = f"/api/tarefas-agendadas/{t['id']}/executar"
    assert client.post(url, headers=ADMIN).json()["tratados"] == 1
    assert client.post(url, headers=ADMIN).json()["tratados"] == 0  # não repete
    tipos = [n["tipo"] for n in client.get("/api/notificacoes", headers=OPERADOR).json()["itens"]]
    assert tipos.count("LEMBRETE") == 1
    assert client.get(f"/api/chamados/{c}", headers=OPERADOR).json()["status"]["nome"] == "Aguardando Cliente"

    # movimentado depois do lembrete e parado de novo: lembra outra vez
    with Session(engine) as db:
        db.get(Chamado, c).atualizado_em = agora_utc() + timedelta(hours=1)
        db.commit()
        assert servico.executar(db, t["id"], agora_utc() + timedelta(days=10)).tratados == 1


def test_job_roda_so_o_que_venceu_e_reagenda(client, engine):
    abrir_em_espera(client, engine)
    t = tarefa(client, intervalo_minutos=30)
    agora = agora_utc()
    with Session(engine) as db:
        assert servico.executar_vencidas(db, agora) == 1
        assert servico.executar_vencidas(db, agora + timedelta(minutes=10)) == 0  # ainda não é a hora
        assert servico.executar_vencidas(db, agora + timedelta(minutes=31)) == 1
        db.get(TarefaAgendada, t["id"]).ativo = False
        db.commit()
        assert servico.executar_vencidas(db, agora + timedelta(days=1)) == 0  # inativa não roda


def test_alterar_e_apagar(client, engine):
    abrir_em_espera(client, engine)
    t = tarefa(client)
    r = client.patch(f"/api/tarefas-agendadas/{t['id']}", json={"dias_parado": 30, "ativo": False}, headers=ADMIN)
    assert r.status_code == 200 and r.json()["dias_parado"] == 30 and not r.json()["ativo"]
    assert client.post(f"/api/tarefas-agendadas/{t['id']}/executar", headers=ADMIN).json()["tratados"] == 0
    assert client.delete(f"/api/tarefas-agendadas/{t['id']}", headers=ADMIN).status_code == 204
    assert client.get(f"/api/tarefas-agendadas/{t['id']}", headers=ADMIN).status_code == 404


def _status_do_chamado(client, id_):
    return client.get(f"/api/chamados/{id_}", headers=OPERADOR).json()["status"]["nome"]


def test_confere_o_chamado_de_novo_antes_de_tratar(client, engine):
    c, = abrir_em_espera(client, engine)
    t = tarefa(client)
    agora = agora_utc()
    with Session(engine) as db:
        tarefa_db = db.get(TarefaAgendada, t["id"])
        chamado = db.get(Chamado, c)  # candidato "lido de uma vez"
        # enquanto isso, outro operador movimenta o chamado
        client.post(f"/api/chamados/{c}/interacoes", json={"texto": "voltou", "status_id": _id(client, "status", "Andamento")},
                    headers=OPERADOR)
        assert servico._tratar(db, tarefa_db, chamado, agora) is False
    assert _status_do_chamado(client, c) == "Andamento"

    # voltou para a espera, mas movimentado agora (não está parado há 7 dias)
    client.post(f"/api/chamados/{c}/interacoes", json={"texto": "aguardo", "status_id": _id(client, "status", "Aguardando Cliente")},
                headers=OPERADOR)
    with Session(engine) as db:
        assert servico._tratar(db, db.get(TarefaAgendada, t["id"]), db.get(Chamado, c), agora) is False
    assert _status_do_chamado(client, c) == "Aguardando Cliente"


def test_execucao_manual_nao_roda_junto_com_outra(client, engine):
    abrir_em_espera(client, engine)
    t = tarefa(client)
    url = f"/api/tarefas-agendadas/{t['id']}/executar"
    with Session(engine) as db:  # o job está com a tarefa reservada
        db.get(TarefaAgendada, t["id"]).executando_ate = agora_utc() + timedelta(minutes=10)
        db.commit()
        assert servico.executar_vencidas(db) == 0
    assert client.post(url, headers=ADMIN).status_code == 409
    with Session(engine) as db:  # reserva vencida (servidor caiu): libera
        db.get(TarefaAgendada, t["id"]).executando_ate = agora_utc() - timedelta(minutes=1)
        db.commit()
    assert client.post(url, headers=ADMIN).json()["tratados"] == 1
    assert client.get(f"/api/tarefas-agendadas/{t['id']}", headers=ADMIN).status_code == 200
    with Session(engine) as db:
        assert db.get(TarefaAgendada, t["id"]).executando_ate is None  # reserva liberada no fim


def test_fechar_e_historico_gravam_juntos(client, engine, monkeypatch):
    c, = abrir_em_espera(client, engine)
    t = tarefa(client)

    def quebra(*a, **k):
        raise RuntimeError("falha no log")

    monkeypatch.setattr(servico, "registrar_log", quebra)
    r = client.post(f"/api/tarefas-agendadas/{t['id']}/executar", headers=ADMIN)
    assert r.json() == {"analisados": 1, "tratados": 0, "erros": 1}
    assert _status_do_chamado(client, c) == "Aguardando Cliente"  # não ficou fechado sem a linha TAREFA
    with Session(engine) as db:
        assert db.get(Chamado, c).resolvido_em is None
        assert db.query(ChamadoLog).filter_by(chamado_id=c, acao="STATUS").count() == 1  # só o da espera
    assert "falha no log" in client.get(f"/api/tarefas-agendadas/{t['id']}", headers=ADMIN).json()["ultimo_erro"]

    monkeypatch.undo()
    assert client.post(f"/api/tarefas-agendadas/{t['id']}/executar", headers=ADMIN).json()["tratados"] == 1
    assert _status_do_chamado(client, c) == "Resolvido"


def test_sessao_quebrada_nao_deixa_a_reserva_presa(client, engine, monkeypatch):
    import pytest
    from sqlalchemy.exc import IntegrityError

    from app.models import TarefaAplicada

    abrir_em_espera(client, engine)
    t = tarefa(client)

    def quebra(db, tarefa_, agora):
        db.add(TarefaAplicada(tarefa_id=None, chamado_id=None))  # viola NOT NULL: a sessão pede rollback
        db.flush()

    monkeypatch.setattr(servico, "_candidatos", quebra)
    with Session(engine) as db:
        with pytest.raises(IntegrityError):
            servico.executar(db, t["id"])
    with Session(engine) as db:
        assert db.get(TarefaAgendada, t["id"]).executando_ate is None  # liberou na hora
