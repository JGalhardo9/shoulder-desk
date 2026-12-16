"""Cadastros de campos extras e auto-categorias."""

import pytest

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


@pytest.fixture(autouse=True)
def como_admin(client):
    client.headers.update(ADMIN)


def _ref(client, rota, nome=None):
    itens = client.get(f"/api/{rota}").json()
    return next(i["id"] for i in itens if nome is None or i["nome"] == nome)


# ---------------- campos extras ----------------

def test_campo_lista(client):
    r = client.post("/api/campos-extras", json={"nome": "Loja", "tipo": "L", "opcoes": [" A ", "B", "a", ""], "multipla": True})
    assert r.status_code == 201, r.text
    c = r.json()
    assert c["opcoes"] == ["A", "B"] and c["multipla"] and c["total_assuntos"] == 0
    # virar texto limpa as opções e a múltipla escolha
    c = client.patch(f"/api/campos-extras/{c['id']}", json={"tipo": "T", "mascara": "000"}).json()
    assert c["opcoes"] == [] and c["multipla"] is False and c["mascara"] == "000"
    # máscara só vale para texto
    assert client.patch(f"/api/campos-extras/{c['id']}", json={"tipo": "N"}).json()["mascara"] is None


def test_lista_sem_opcoes_recusada(client):
    assert client.post("/api/campos-extras", json={"nome": "X", "tipo": "L", "opcoes": []}).status_code == 422


def test_conta_assuntos_do_campo(client):
    ac = client.get("/api/auto-categorias", params={"busca": "Venda"}).json()[0]
    campo = client.get(f"/api/campos-extras/{ac['campos_extras_ids'][0]}").json()
    assert campo["total_assuntos"] >= 1


# ---------------- auto-categorias ----------------

def _nova(client, **extra):
    corpo = {
        "assunto": "TI - TESTE - IMPRESSORA",
        "grupo_id": _ref(client, "grupos", "Sistemas"),
        "tipo_ocorrencia_id": _ref(client, "tipos-ocorrencia"),
        "categoria_id": _ref(client, "categorias", "TI - PAROU DE FUNCIONAR"),
        "impacto": 3, "urgencia": 2,
        "descricao": "  Diga o modelo da impressora.  ",
        **extra,
    }
    return client.post("/api/auto-categorias", json=corpo)


def test_criar_aparece_no_catalogo(client):
    campos = [c["id"] for c in client.get("/api/campos-extras").json()][:3]
    r = _nova(client, campos_extras_ids=[campos[2], campos[0]], exige_anexo=True)
    assert r.status_code == 201, r.text
    a = r.json()
    assert a["campos_extras_ids"] == [campos[2], campos[0]] and a["descricao"] == "Diga o modelo da impressora."
    item = next(i for i in client.get("/api/catalogo", headers=LOJA).json() if i["id"] == a["id"])
    assert [c["id"] for c in item["campos_extras"]] == [campos[2], campos[0]] and item["exige_anexo"]


def test_reordenar_e_tirar_campos(client):
    campos = [c["id"] for c in client.get("/api/campos-extras").json()][:3]
    a = _nova(client, campos_extras_ids=campos).json()
    a = client.patch(f"/api/auto-categorias/{a['id']}", json={"campos_extras_ids": [campos[2], campos[0]]}).json()
    assert a["campos_extras_ids"] == [campos[2], campos[0]]
    assert client.patch(f"/api/auto-categorias/{a['id']}", json={"campos_extras_ids": []}).json()["campos_extras_ids"] == []


def test_assunto_repetido(client):
    _nova(client)
    assert _nova(client).status_code == 409


def test_sub_categoria_de_outra_categoria(client):
    subs = client.get("/api/sub-categorias").json()
    duvidas = _ref(client, "categorias", "DÚVIDAS")
    de_outra = next(s for s in subs if s["categoria_id"] != duvidas)
    da_categoria = next(s for s in subs if s["categoria_id"] == duvidas)
    assert _nova(client, categoria_id=duvidas, sub_categoria_id=de_outra["id"]).status_code == 422
    a = _nova(client, categoria_id=duvidas, sub_categoria_id=da_categoria["id"]).json()
    assert a["sub_categoria"]["id"] == da_categoria["id"]
    # trocar a categoria tira a sub-categoria que não é dela
    a = client.patch(f"/api/auto-categorias/{a['id']}", json={"categoria_id": de_outra["categoria_id"]}).json()
    assert a["sub_categoria"] is None


@pytest.mark.parametrize("extra", [{"grupo_id": 999}, {"impacto": 4}, {"campos_extras_ids": [999]}, {"assunto": " "}])
def test_dados_invalidos(client, extra):
    assert _nova(client, **extra).status_code == 422


def test_desativar_some_do_catalogo(client):
    a = _nova(client).json()
    client.patch(f"/api/auto-categorias/{a['id']}", json={"ativo": False})
    assert a["id"] not in [i["id"] for i in client.get("/api/catalogo", headers=LOJA).json()]


def test_so_admin_altera(client):
    client.headers.pop("X-Usuario-Id")
    assert client.get("/api/auto-categorias", headers=OPERADOR).status_code == 200
    assert client.post("/api/campos-extras", json={"nome": "X"}, headers=OPERADOR).status_code == 403
    assert client.patch("/api/auto-categorias/2", json={"ativo": False}, headers=LOJA).status_code == 403


def test_apagar_campo_extra_sai_dos_assuntos(client):
    campo = client.post("/api/campos-extras", json={"nome": "Campo temporário", "tipo": "T"}).json()["id"]
    ac = _nova(client, campos_extras_ids=[campo]).json()["id"]
    assert client.delete(f"/api/campos-extras/{campo}").status_code == 204
    assert client.get(f"/api/auto-categorias/{ac}").json()["campos_extras_ids"] == []


def test_apagar_auto_categoria(client):
    ac = _nova(client).json()["id"]
    assert client.delete(f"/api/auto-categorias/{ac}").status_code == 204
    assert client.get(f"/api/auto-categorias/{ac}").status_code == 404


def test_nao_apaga_auto_categoria_usada_em_chamado(client):
    r = client.post("/api/chamados", json={"auto_categoria_id": 2, "descricao": "x"}, headers=LOJA)
    assert r.status_code == 201
    r = client.delete("/api/auto-categorias/2")
    assert r.status_code == 409 and "1 chamado" in r.json()["detail"]
