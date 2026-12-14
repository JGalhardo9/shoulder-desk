"""Catálogo de assuntos (auto-categorias ativas) para abrir chamado."""

ADMIN = {"X-Usuario-Id": "1"}
LOJA = {"X-Usuario-Id": "3"}


def test_exige_usuario(client):
    assert client.get("/api/catalogo").status_code == 401


def test_lista_para_o_solicitante_com_prioridade_e_caminho(client):
    r = client.get("/api/catalogo", headers=LOJA)
    assert r.status_code == 200
    itens = {i["id"]: i for i in r.json()}
    caixas = itens[2]
    assert caixas["caminho"] == ["TI", "PAROU DE FUNCIONAR", "CAIXAS ON-LINE"]
    assert caixas["grupo"]["nome"] == "Redes Lojas"
    assert caixas["prioridade"]["id"] == 1  # Alta x Alta = Crítica
    assert caixas["descricao"].startswith("Informe o número do caixa")
    assert [c["nome"] for c in caixas["catalogos"]] == ["Lojas"]


def test_filtra_por_catalogo_e_busca(client):
    lojas = next(c["id"] for c in client.get("/api/catalogos", headers=ADMIN).json() if c["nome"] == "Lojas")
    assert [i["id"] for i in client.get("/api/catalogo", params={"catalogo_id": lojas}, headers=LOJA).json()] == [2]
    assert [i["id"] for i in client.get("/api/catalogo", params={"busca": "linx"}, headers=LOJA).json()] == [1]


def test_nao_mostra_auto_categoria_inativa(client, db):
    from app.models import AutoCategoria

    db.get(AutoCategoria, 1).ativo = False
    db.commit()
    assert [i["id"] for i in client.get("/api/catalogo", headers=LOJA).json()] == [2]
