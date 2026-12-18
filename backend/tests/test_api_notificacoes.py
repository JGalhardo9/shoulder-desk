"""O sino: quem recebe cada aviso e marcar como lido."""

from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.models import Chamado
from app.services import sla as sla_servico

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}  # equipe Sistemas
LOJA = {"X-Usuario-Id": "3"}
ANDAMENTO = 2


def _grupo(client, nome):
    return next(g["id"] for g in client.get("/api/grupos", headers=ADMIN).json() if g["nome"] == nome)


def avisos(client, headers):
    r = client.get("/api/notificacoes", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def abrir_em_sistemas(client):
    r = client.post("/api/chamados", headers=LOJA, json={
        "assunto": "Sistema fora", "descricao": "Não entra", "grupo_id": _grupo(client, "Sistemas")})
    assert r.status_code == 201, r.text
    return r.json()


def interagir(client, id_, headers=OPERADOR, **dados):
    r = client.post(f"/api/chamados/{id_}/interacoes", json=dados, headers=headers)
    assert r.status_code == 201, r.text


def test_novo_chamado_avisa_a_fila_do_grupo(client):
    c = abrir_em_sistemas(client)
    a = avisos(client, OPERADOR)
    assert a["nao_lidas"] == 1
    n = a["itens"][0]
    assert (n["tipo"], n["chamado_id"], n["chamado_codigo"]) == ("NOVO_CHAMADO", c["id"], c["codigo"])
    assert "Sistemas" in n["texto"] and not n["lida"]
    assert avisos(client, ADMIN)["nao_lidas"] == 0  # não é da equipe
    assert avisos(client, LOJA)["nao_lidas"] == 0  # quem abriu não é avisado


def test_resposta_vai_e_volta(client):
    c = abrir_em_sistemas(client)
    interagir(client, c["id"], texto="Verificando", status_id=ANDAMENTO)
    n = avisos(client, LOJA)["itens"][0]
    assert n["tipo"] == "RESPOSTA" and n["texto"] == "Operador Teste respondeu e o status mudou para Andamento"
    assert n["autor_nome"] == "Operador Teste"

    interagir(client, c["id"], headers=LOJA, texto="Obrigado")  # sem operador: avisa a fila
    assert avisos(client, OPERADOR)["itens"][0]["texto"] == "Loja Teste 01 respondeu"


def test_comentario_interno_nao_avisa_o_solicitante(client):
    c = abrir_em_sistemas(client)
    interagir(client, c["id"], texto="nota", publica=False)
    assert avisos(client, LOJA)["nao_lidas"] == 0


def test_transferir_e_assumir(client):
    c = abrir_em_sistemas(client)
    interagir(client, c["id"], headers=ADMIN, transferir_grupo_id=_grupo(client, "Sistemas"), transferir_operador_id=2)
    assert avisos(client, OPERADOR)["itens"][0]["texto"] == "Admin Teste transferiu o chamado para você"

    assert client.post(f"/api/chamados/{c['id']}/assumir", headers=ADMIN).status_code == 200
    assert avisos(client, OPERADOR)["itens"][0]["texto"] == "Admin Teste assumiu um chamado que estava com você"
    assert avisos(client, LOJA)["itens"][0]["texto"] == "Admin Teste está atendendo seu chamado"


def test_mencao(client):
    c = abrir_em_sistemas(client)
    r = client.post(f"/api/chamados/{c['id']}/comentarios", json={"texto": "Vê isso", "mencionar_ids": [1]},
                    headers=OPERADOR)
    assert r.status_code == 201, r.text
    assert avisos(client, ADMIN)["itens"][0]["tipo"] == "MENCAO"


def test_sla_vencido_avisa_a_fila(client, engine):
    c = abrir_em_sistemas(client)
    with Session(engine) as db:
        db.get(Chamado, c["id"]).sla_expira_em = datetime(2020, 1, 1)
        db.commit()
        sla_servico.verificar_violacoes(db)
    assert [n["tipo"] for n in avisos(client, OPERADOR)["itens"]] == ["SLA_VIOLADO", "NOVO_CHAMADO"]


def test_sla_perto_de_vencer_avisa_uma_vez(client, engine):
    c = abrir_em_sistemas(client)
    agora = datetime(2030, 1, 1, 12, 0)
    with Session(engine) as db:
        db.get(Chamado, c["id"]).sla_expira_em = agora + timedelta(minutes=10)
        db.commit()
        assert sla_servico.verificar_violacoes(db, agora) == 0
        assert sla_servico.verificar_violacoes(db, agora + timedelta(minutes=1)) == 0  # sem aviso repetido
    itens = avisos(client, OPERADOR)["itens"]
    assert [n["tipo"] for n in itens] == ["SLA_AVISO", "NOVO_CHAMADO"]
    assert "10 min" in itens[0]["texto"]


def test_sla_longe_do_prazo_nao_avisa(client, engine):
    c = abrir_em_sistemas(client)
    agora = datetime(2030, 1, 1, 12, 0)
    with Session(engine) as db:
        db.get(Chamado, c["id"]).sla_expira_em = agora + timedelta(minutes=16)
        db.commit()
        sla_servico.verificar_violacoes(db, agora)
    assert [n["tipo"] for n in avisos(client, OPERADOR)["itens"]] == ["NOVO_CHAMADO"]


def test_sla_aviso_e_depois_vencimento(client, engine):
    c = abrir_em_sistemas(client)
    agora = datetime(2030, 1, 1, 12, 0)
    with Session(engine) as db:
        db.get(Chamado, c["id"]).sla_expira_em = agora + timedelta(minutes=5)
        db.commit()
        sla_servico.verificar_violacoes(db, agora)
        assert sla_servico.verificar_violacoes(db, agora + timedelta(minutes=6)) == 1
        sla_servico.verificar_violacoes(db, agora + timedelta(minutes=7))
    assert [n["tipo"] for n in avisos(client, OPERADOR)["itens"]] == ["SLA_VIOLADO", "SLA_AVISO", "NOVO_CHAMADO"]


def test_sla_pausado_nao_avisa(client, engine):
    c = abrir_em_sistemas(client)
    agora = datetime(2030, 1, 1, 12, 0)
    with Session(engine) as db:
        ch = db.get(Chamado, c["id"])
        ch.sla_expira_em = agora + timedelta(minutes=5)
        ch.sla_pausado_em = agora
        db.commit()
        sla_servico.verificar_violacoes(db, agora)
    assert [n["tipo"] for n in avisos(client, OPERADOR)["itens"]] == ["NOVO_CHAMADO"]


def test_marcar_lidas(client):
    c1, c2 = abrir_em_sistemas(client), abrir_em_sistemas(client)
    assert avisos(client, OPERADOR)["nao_lidas"] == 2
    r = client.post("/api/notificacoes/lidas", json={"chamado_id": c1["id"]}, headers=OPERADOR)
    assert r.json() == {"marcadas": 1}
    assert client.post("/api/notificacoes/lidas", json={}, headers=ADMIN).json() == {"marcadas": 0}  # só as suas
    a = avisos(client, OPERADOR)
    assert a["nao_lidas"] == 1 and {n["chamado_id"]: n["lida"] for n in a["itens"]} == {c1["id"]: True, c2["id"]: False}
    client.post("/api/notificacoes/lidas", json={}, headers=OPERADOR)
    assert avisos(client, OPERADOR)["nao_lidas"] == 0
    assert len(client.get("/api/notificacoes?so_nao_lidas=true", headers=OPERADOR).json()["itens"]) == 0


def test_apagar(client):
    c1, c2, c3 = abrir_em_sistemas(client), abrir_em_sistemas(client), abrir_em_sistemas(client)
    ids = [n["id"] for n in avisos(client, OPERADOR)["itens"]]
    assert client.delete(f"/api/notificacoes/{ids[0]}", headers=ADMIN).status_code == 404  # não é dele
    assert client.delete(f"/api/notificacoes/{ids[0]}", headers=OPERADOR).status_code == 204
    assert len(avisos(client, OPERADOR)["itens"]) == 2
    client.post("/api/notificacoes/lidas", json={"chamado_id": c1["id"]}, headers=OPERADOR)
    assert client.delete("/api/notificacoes?so_lidas=true", headers=OPERADOR).json() == {"apagadas": 1}
    assert client.delete("/api/notificacoes", headers=OPERADOR).json() == {"apagadas": 1}
    assert avisos(client, OPERADOR) == {"itens": [], "nao_lidas": 0, "nao_vistas": 0}


def test_bolinha_do_sino_some_ao_abrir_mas_o_aviso_continua_nao_lido(client):
    r = client.post("/api/chamados", headers={"X-Usuario-Id": "3"}, json={"auto_categoria_id": 1, "descricao": "x"})
    assert r.status_code == 201
    op = {"X-Usuario-Id": "2"}
    d = client.get("/api/notificacoes", headers=op).json()
    assert d["nao_vistas"] == d["nao_lidas"] >= 1
    assert client.post("/api/notificacoes/vistas", headers=op).json()["vistas"] >= 1
    d = client.get("/api/notificacoes", headers=op).json()
    assert d["nao_vistas"] == 0 and d["nao_lidas"] >= 1
