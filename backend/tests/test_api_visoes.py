"""Visões salvas: pessoal x compartilhada, validação dos filtros, nome único, permissão e auditoria."""

from app.models import AuditoriaLog, Chamado, Tag

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


def criar(client, headers, nome="Minha", compartilhada=False, filtros=None):
    return client.post("/api/visoes", headers=headers,
                       json={"nome": nome, "compartilhada": compartilhada, "filtros": filtros or {"aba": "todos"}})


def test_crud_pessoal_e_isolamento(client):
    r = criar(client, OPERADOR, filtros={"aba": "meus", "tag_id": [1]})
    assert r.status_code == 201, r.text
    v = r.json()
    assert v["compartilhada"] is False and v["filtros"]["aba"] == "meus" and v["filtros"]["tag_id"] == [1]
    # outro usuário não vê, não lê, não altera, não apaga (404)
    assert client.get("/api/visoes", headers=ADMIN).json() == []
    for m, kw in (("get", {}), ("patch", {"json": {"nome": "X"}}), ("delete", {})):
        assert getattr(client, m)(f"/api/visoes/{v['id']}", headers=ADMIN, **kw).status_code == 404
    # o dono altera e apaga
    r = client.patch(f"/api/visoes/{v['id']}", headers=OPERADOR, json={"nome": "Nova", "filtros": {"busca": "x"}})
    assert r.json()["nome"] == "Nova" and r.json()["filtros"] == {**r.json()["filtros"], "busca": "x", "aba": None}
    assert client.delete(f"/api/visoes/{v['id']}", headers=OPERADOR).status_code == 204
    assert client.get("/api/visoes", headers=OPERADOR).json() == []


def test_compartilhada_so_admin_gerencia_todos_veem(client):
    assert criar(client, OPERADOR, "Fila", True).status_code == 403
    r = criar(client, ADMIN, "Fila", True)
    assert r.status_code == 201 and r.json()["compartilhada"] is True
    vid = r.json()["id"]
    for h in (OPERADOR, LOJA):
        assert [x["id"] for x in client.get("/api/visoes", headers=h).json()] == [vid]
        assert client.get(f"/api/visoes/{vid}", headers=h).status_code == 200
        assert client.patch(f"/api/visoes/{vid}", headers=h, json={"nome": "X"}).status_code == 403
        assert client.delete(f"/api/visoes/{vid}", headers=h).status_code == 403
    assert client.patch(f"/api/visoes/{vid}", headers=ADMIN, json={"nome": "Fila 2"}).status_code == 200
    assert client.delete(f"/api/visoes/{vid}", headers=ADMIN).status_code == 204


def test_ordem_compartilhadas_primeiro_depois_pessoais_por_nome(client):
    criar(client, ADMIN, "Zeta", True)
    criar(client, ADMIN, "beta")
    criar(client, ADMIN, "Alfa")
    criar(client, ADMIN, "Omega", True)
    assert [(v["nome"], v["compartilhada"]) for v in client.get("/api/visoes", headers=ADMIN).json()] == [
        ("Omega", True), ("Zeta", True), ("Alfa", False), ("beta", False)]


def test_filtros_invalidos_422(client):
    for filtros in ({"inexistente": 1}, {"aba": "xyz"}, {"status_id": "abc"}, {"grupo_id": 0},
                    {"tag_id": [0]}, {"pagina": 2}):
        assert criar(client, OPERADOR, filtros=filtros).status_code == 422, filtros
    assert criar(client, OPERADOR, nome="  ").status_code == 422
    assert client.post("/api/visoes", headers=OPERADOR, json={"nome": "A", "extra": 1}).status_code == 422
    v = criar(client, OPERADOR).json()
    assert client.patch(f"/api/visoes/{v['id']}", headers=OPERADOR, json={"filtros": {"x": 1}}).status_code == 422


def test_nome_unico_por_dono_409(client):
    assert criar(client, OPERADOR, "Fila").status_code == 201
    assert criar(client, OPERADOR, "fila").status_code == 409
    assert criar(client, ADMIN, "Fila").status_code == 201  # outro dono pode repetir
    assert criar(client, ADMIN, "Fila", True).status_code == 201  # compartilhada é outro grupo
    assert criar(client, ADMIN, "FILA", True).status_code == 409
    outra = criar(client, OPERADOR, "Outra").json()
    assert client.patch(f"/api/visoes/{outra['id']}", headers=OPERADOR, json={"nome": "Fila"}).status_code == 409
    assert client.patch(f"/api/visoes/{outra['id']}", headers=OPERADOR, json={"nome": "Outra"}).status_code == 200


def abrir(client, headers, auto_categoria_id=2):
    r = client.post("/api/chamados", headers=headers, json={"auto_categoria_id": auto_categoria_id, "descricao": "Teste"})
    assert r.status_code == 201, r.text
    return r.json()


def ids(client, h=OPERADOR, **params):
    r = client.get("/api/chamados", params={"tamanho": 100, **params}, headers=h)
    assert r.status_code == 200, r.text
    return {c["id"] for c in r.json()["itens"]}


def test_abrir_visao_aplica_filtros(client):
    a, b = abrir(client, LOJA)["id"], abrir(client, LOJA)["id"]
    tag = client.post("/api/tags", json={"nome": "Urgente"}, headers=ADMIN).json()
    client.post(f"/api/chamados/{a}/tags", json={"tag_id": tag["id"]}, headers=OPERADOR)
    vid = criar(client, OPERADOR, "Urgentes", filtros={"aba": "todos", "tag_id": [tag["id"]]}).json()["id"]
    assert ids(client, visao=vid) == {a}
    assert ids(client, aba="todos") == {a, b}
    # parâmetro enviado substitui o da visão; busca livre combina com ela
    assert ids(client, visao=vid, aba="encerrados") == set()
    assert client.get("/api/chamados", params={"visao": 9999}, headers=OPERADOR).status_code == 404
    assert client.get("/api/chamados", params={"visao": vid}, headers=ADMIN).status_code == 404  # pessoal alheia


def test_visao_nao_fura_permissao(client):
    minha = abrir(client, LOJA)["id"]
    alheia = abrir(client, ADMIN)["id"]
    vid = criar(client, ADMIN, "Todos", True, {"aba": "todos"}).json()["id"]
    assert ids(client, visao=vid) == {minha, alheia}  # operador vê tudo
    assert ids(client, visao=vid, h=LOJA) == {minha}  # a loja só os dela, mesmo com a visão compartilhada
    # filtro de solicitante alheio (admin, id 1) dentro da visão também não amplia o que a loja vê
    v2 = criar(client, ADMIN, "Do admin", True, {"aba": "todos", "solicitante_id": 1}).json()["id"]
    assert ids(client, visao=v2, h=LOJA) == set()


def test_auditoria_so_das_compartilhadas(client, db):
    pessoal = criar(client, ADMIN, "Pessoal").json()["id"]
    client.patch(f"/api/visoes/{pessoal}", headers=ADMIN, json={"nome": "Pessoal 2"})
    client.delete(f"/api/visoes/{pessoal}", headers=ADMIN)
    assert db.query(AuditoriaLog).filter_by(entidade="VisaoSalva").count() == 0

    comp = criar(client, ADMIN, "Geral", True).json()["id"]
    client.patch(f"/api/visoes/{comp}", headers=ADMIN, json={"nome": "Geral 2"})
    client.delete(f"/api/visoes/{comp}", headers=ADMIN)
    acoes = [a.acao for a in db.query(AuditoriaLog).filter_by(entidade="VisaoSalva").order_by(AuditoriaLog.id)]
    assert acoes == ["CRIAR", "ALTERAR", "APAGAR"]


def test_sem_login_401(client):
    assert client.get("/api/visoes").status_code in (401, 403)
