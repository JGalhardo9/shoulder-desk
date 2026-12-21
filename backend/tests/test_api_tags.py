"""Tags: cadastro (admin), adicionar/remover no chamado, filtro da lista, só operadores veem."""

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import ChamadoLog, ChamadoTag, Tag

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


def tag(client, nome="Urgente-cliente", **extra):
    r = client.post("/api/tags", json={"nome": nome} | extra, headers=ADMIN)
    assert r.status_code == 201, r.text
    return r.json()


def chamado(client):
    r = client.post("/api/chamados", json={"auto_categoria_id": 2, "descricao": "x"}, headers=LOJA)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def marcar(client, c, t, headers=OPERADOR):
    return client.post(f"/api/chamados/{c}/tags", json={"tag_id": t["id"]}, headers=headers)


def ids_da_lista(client, headers=OPERADOR, **params):
    r = client.get("/api/chamados", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return {i["id"] for i in r.json()["itens"]}


def test_cadastro_so_admin_altera_e_so_operador_le(client):
    assert client.post("/api/tags", json={"nome": "x"}, headers=OPERADOR).status_code == 403
    assert client.get("/api/tags", headers=LOJA).status_code == 403
    t = tag(client, cor="#ff0000")
    assert t["cor"] == "#FF0000" and t["ativo"]
    assert [x["nome"] for x in client.get("/api/tags", headers=OPERADOR).json()] == ["Urgente-cliente"]
    assert client.patch(f"/api/tags/{t['id']}", json={"nome": "y"}, headers=OPERADOR).status_code == 403
    assert client.delete(f"/api/tags/{t['id']}", headers=OPERADOR).status_code == 403


def test_validacoes_do_cadastro(client):
    tag(client, "Financeiro")
    assert client.post("/api/tags", json={"nome": "financeiro"}, headers=ADMIN).status_code == 409  # sem diferenciar caixa
    assert client.post("/api/tags", json={"nome": "  "}, headers=ADMIN).status_code == 422
    assert client.post("/api/tags", json={"nome": "a" * 51}, headers=ADMIN).status_code == 422
    assert client.post("/api/tags", json={"nome": "cor", "cor": "vermelho"}, headers=ADMIN).status_code == 422
    t = tag(client, "Outra", cor="#00ff00")
    r = client.patch(f"/api/tags/{t['id']}", json={"cor": None, "ativo": False}, headers=ADMIN)
    assert r.json()["cor"] is None and r.json()["ativo"] is False
    assert client.patch(f"/api/tags/{t['id']}", json={"nome": "Financeiro"}, headers=ADMIN).status_code == 409
    assert [x["nome"] for x in client.get("/api/tags", params={"ativo": True}, headers=ADMIN).json()] == ["Financeiro"]


def test_adicionar_remover_e_historico(client, engine):
    c, t = chamado(client), tag(client)
    r = marcar(client, c, t)
    assert r.status_code == 200 and [x["nome"] for x in r.json()] == ["Urgente-cliente"]
    assert marcar(client, c, t).json() == r.json()  # repetir não duplica
    d = client.get(f"/api/chamados/{c}", headers=OPERADOR).json()
    assert [x["id"] for x in d["tags"]] == [t["id"]]
    assert "TAG_ADICIONADA" in [l["acao"] for l in d["logs"]]
    assert client.get(f"/api/chamados/{c}/tags", headers=OPERADOR).json() == r.json()

    r = client.delete(f"/api/chamados/{c}/tags/{t['id']}", headers=OPERADOR)
    assert r.status_code == 200 and r.json() == []
    assert client.delete(f"/api/chamados/{c}/tags/{t['id']}", headers=OPERADOR).status_code == 200  # já removida
    with Session(engine) as db:
        acoes = [l.acao for l in db.query(ChamadoLog).filter_by(chamado_id=c)]
        assert acoes.count("TAG_ADICIONADA") == 1 and acoes.count("TAG_REMOVIDA") == 1


def test_erros_ao_marcar(client):
    c, t = chamado(client), tag(client)
    assert marcar(client, c, t, LOJA).status_code == 403
    assert client.delete(f"/api/chamados/{c}/tags/{t['id']}", headers=LOJA).status_code == 403
    assert client.post(f"/api/chamados/{c}/tags", json={"tag_id": 999}, headers=OPERADOR).status_code == 404
    assert client.post("/api/chamados/9999/tags", json={"tag_id": t["id"]}, headers=OPERADOR).status_code == 404
    client.patch(f"/api/tags/{t['id']}", json={"ativo": False}, headers=ADMIN)
    assert marcar(client, c, t).status_code == 422  # desativada não entra em chamado novo


def test_solicitante_nao_ve_tags(client):
    c, t = chamado(client), tag(client)
    marcar(client, c, t)
    assert client.get(f"/api/chamados/{c}", headers=LOJA).json()["tags"] == []
    itens = client.get("/api/chamados", headers=LOJA).json()["itens"]
    assert itens and all(i["tags"] == [] for i in itens)
    # filtrar por tag não vaza nada para o solicitante: o parâmetro é ignorado
    outro = chamado(client)
    assert ids_da_lista(client, LOJA, tag_id=t["id"]) == {c, outro}


def test_filtro_por_tag_na_lista(client):
    a, b, c = chamado(client), chamado(client), chamado(client)
    t1, t2 = tag(client, "T1"), tag(client, "T2")
    marcar(client, a, t1)
    marcar(client, a, t2)
    marcar(client, b, t1)
    assert ids_da_lista(client, tag_id=t1["id"]) == {a, b}
    assert ids_da_lista(client, tag_id=t2["id"]) == {a}
    assert ids_da_lista(client, tag_id=[t1["id"], t2["id"]]) == {a}  # todas
    assert ids_da_lista(client, tag_id=[t1["id"], t1["id"]]) == {a, b}
    assert ids_da_lista(client, tag_id=999) == set()
    itens = client.get("/api/chamados", params={"tag_id": t1["id"]}, headers=OPERADOR).json()["itens"]
    por_id = {i["id"]: [x["nome"] for x in i["tags"]] for i in itens}
    assert por_id == {a: ["T1", "T2"], b: ["T1"]}
    total = client.get("/api/chamados", params={"tag_id": t1["id"]}, headers=OPERADOR).json()["total"]
    assert total == 2  # contagem acompanha o filtro, sem duplicar linhas


def test_apagar_tag_tira_dos_chamados(client, engine):
    c, t = chamado(client), tag(client)
    marcar(client, c, t)
    assert client.delete(f"/api/tags/{t['id']}", headers=ADMIN).status_code == 204
    assert client.get(f"/api/chamados/{c}", headers=OPERADOR).json()["tags"] == []
    with Session(engine) as db:
        assert db.query(ChamadoTag).count() == 0


def _corrida(monkeypatch, engine, antes_do_erro):
    """Faz o 1º commit falhar com IntegrityError, como se outra requisição tivesse gravado antes."""
    original = Session.commit
    estado = {"n": 0}

    def commit(self):
        estado["n"] += 1
        if estado["n"] == 1:
            self.rollback()
            antes_do_erro()
            raise IntegrityError("INSERT", {}, Exception("UNIQUE constraint failed"))
        return original(self)

    monkeypatch.setattr(Session, "commit", commit)


def test_criar_tag_em_corrida_devolve_409(client, engine, monkeypatch):
    def outra_requisicao():
        with Session(engine) as s:
            s.add(Tag(nome="Corrida"))
            s.commit()

    _corrida(monkeypatch, engine, outra_requisicao)
    r = client.post("/api/tags", json={"nome": "Corrida"}, headers=ADMIN)
    assert r.status_code == 409 and "Corrida" in r.json()["detail"]


def test_adicionar_tag_em_corrida_e_idempotente(client, engine, monkeypatch):
    c, t = chamado(client), tag(client)

    def outra_requisicao():
        with Session(engine) as s:
            s.add(ChamadoTag(chamado_id=c, tag_id=t["id"], criado_por_id=2))
            s.add(ChamadoLog(chamado_id=c, usuario_id=2, acao="TAG_ADICIONADA"))
            s.commit()

    _corrida(monkeypatch, engine, outra_requisicao)
    r = marcar(client, c, t)
    assert r.status_code == 200 and [x["id"] for x in r.json()] == [t["id"]]
    with Session(engine) as s:
        acoes = [l.acao for l in s.query(ChamadoLog).filter_by(chamado_id=c)]
        assert acoes.count("TAG_ADICIONADA") == 1
