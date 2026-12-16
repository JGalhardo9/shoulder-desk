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
    assert 1 not in [i["id"] for i in client.get("/api/catalogo", headers=LOJA).json()]


def _item(client, trecho):
    return next(i for i in client.get("/api/catalogo", headers=LOJA).json() if trecho in i["nome"])


def test_traz_campos_extras_na_ordem_e_exige_anexo(client):
    compras = _item(client, "Documentos - Compras")
    assert compras["exige_anexo"] is True
    campos = compras["campos_extras"]
    assert [c["nome"] for c in campos][:2] == ["Data de Vencimento", "Nº da nota"]
    assert campos[0]["tipo"] == "D" and campos[0]["ajuda"].startswith("Inserir")
    lista = next(c for c in campos if c["tipo"] == "L")
    assert lista["opcoes"] == ["Compra consumo", "Compra Ativo", "Projeto", "Risco Sacado"]
    assert _item(client, "CAIXAS ON-LINE")["campos_extras"] == []


def test_campo_extra_inativo_some_do_formulario(client, db):
    from app.models import CampoExtra

    db.query(CampoExtra).filter(CampoExtra.nome == "Fornecedor").one().ativo = False
    db.commit()
    assert "Fornecedor" not in [c["nome"] for c in _item(client, "Documentos - Compras")["campos_extras"]]


def test_repeticao_conta_meus_chamados_do_assunto(client):
    venda = _item(client, "Faturamento - Venda")
    url = f"/api/catalogo/{venda['id']}/repeticao"
    assert client.get(url, headers=LOJA).json() == {"abertos": 0, "finalizados_recentes": 0, "dias": 15}
    corpo = {"auto_categoria_id": venda["id"], "descricao": "Nota de venda",
             "campos_extras": {str(venda["campos_extras"][0]["id"]): "Outros"}}
    assert client.post("/api/chamados", json=corpo, headers=LOJA).status_code == 201
    assert client.get(url, headers=LOJA).json()["abertos"] == 1
    assert client.get(url, headers=ADMIN).json()["abertos"] == 0  # só os do próprio usuário
    assert client.get("/api/catalogo/999/repeticao", headers=LOJA).status_code == 404
