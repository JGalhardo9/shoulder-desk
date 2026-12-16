import pytest

ADMIN = {"X-Usuario-Id": "1"}
LOJA = {"X-Usuario-Id": "3"}


@pytest.fixture(autouse=True)
def como_admin(client):
    client.headers.update(ADMIN)


def test_setores_iniciais_com_suas_areas(client):
    setores = client.get("/api/setores").json()
    assert [s["nome"] for s in setores] == ["TI", "Fiscal", "Gente e Gestão"]
    ti = setores[0]
    assert ti["icone"] == "computador" and ti["total_areas"] == 5
    sistemas = next(g for g in client.get("/api/grupos").json() if g["nome"] == "Sistemas")
    assert sistemas["setor_nome"] == "TI" and sistemas["descricao"]


def test_criar_setor_e_mover_area(client):
    r = client.post("/api/setores", json={"nome": "Financeiro", "icone": "dinheiro", "ordem": 4})
    assert r.status_code == 201, r.text
    sid = r.json()["id"]
    g = client.post("/api/grupos", json={"nome": "Contas a pagar", "setor_id": sid, "descricao": "Boletos."}).json()
    assert g["setor_nome"] == "Financeiro"
    g = client.patch(f"/api/grupos/{g['id']}", json={"setor_id": None}).json()
    assert g["setor_id"] is None and g["descricao"] == "Boletos."
    assert client.post("/api/setores", json={"nome": "X", "icone": "inexistente"}).status_code == 422


def test_apagar_setor_deixa_areas_sem_setor(client):
    ti = client.get("/api/setores").json()[0]
    assert client.delete(f"/api/setores/{ti['id']}").status_code == 204
    assert all(g["setor_id"] is None for g in client.get("/api/grupos").json() if g["nome"] == "Sistemas")


def test_so_admin_altera_setores(client):
    assert client.post("/api/setores", json={"nome": "X"}, headers=LOJA).status_code == 403
    assert client.get("/api/setores", headers=LOJA).status_code == 200


def test_catalogo_traz_setor_e_area(client):
    itens = client.get("/api/catalogo", headers=LOJA).json()
    item = next(i for i in itens if i["grupo"]["nome"] == "Sistemas")
    assert item["setor"]["nome"] == "TI" and item["setor"]["icone"] == "computador"
    assert item["grupo"]["descricao"]
    cabine = next(i for i in itens if i["grupo"]["nome"] == "Cabine Fiscal")
    assert cabine["setor"]["nome"] == "Fiscal"


def test_equipes_tem_imagem(client):
    grupos = {g["nome"]: g for g in client.get("/api/grupos", headers=ADMIN).json()}
    assert grupos["Sistemas"]["icone"] == "codigo" and grupos["Cabine Fiscal"]["icone"] == "recibo"
    gid = grupos["Sistemas"]["id"]
    assert client.patch(f"/api/grupos/{gid}", json={"icone": "nuvem"}, headers=ADMIN).json()["icone"] == "nuvem"
    assert client.patch(f"/api/grupos/{gid}", json={"icone": "inventado"}, headers=ADMIN).status_code == 422
    assert client.patch(f"/api/grupos/{gid}", json={"icone": None}, headers=ADMIN).json()["icone"] is None
    # o Criar Chamado recebe a imagem da área
    itens = client.get("/api/catalogo", headers=ADMIN).json()
    assert any(i["grupo"] and i["grupo"]["icone"] for i in itens)
