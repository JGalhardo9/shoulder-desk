import pytest

from app.api.cadastros_simples import CADASTROS_SIMPLES

CAMINHOS_SIMPLES = [c[1] for c in CADASTROS_SIMPLES]


# ----------------------------------------------------------------------------
# Cadastros simples: o mesmo roteiro para todos
# ----------------------------------------------------------------------------

@pytest.mark.parametrize("caminho", CAMINHOS_SIMPLES)
def test_cadastro_simples_ciclo_completo(client, caminho):
    url = f"/api/{caminho}"

    criado = client.post(url, json={"nome": "  Item Novo  "})
    assert criado.status_code == 201, criado.text
    item = criado.json()
    assert item["nome"] == "Item Novo"  # espaços removidos
    assert item["ativo"] is True

    assert client.get(f"{url}/{item['id']}").json() == item
    assert any(i["id"] == item["id"] for i in client.get(url).json())

    # duplicado (sem diferenciar maiúsculas) -> 409
    assert client.post(url, json={"nome": "item novo"}).status_code == 409

    # renomear e desativar
    r = client.patch(f"{url}/{item['id']}", json={"nome": "Item Renomeado", "ativo": False})
    assert r.status_code == 200
    assert r.json() == {"id": item["id"], "nome": "Item Renomeado", "ativo": False}

    ativos = client.get(url, params={"ativo": True}).json()
    inativos = client.get(url, params={"ativo": False}).json()
    assert item["id"] not in [i["id"] for i in ativos]
    assert item["id"] in [i["id"] for i in inativos]


@pytest.mark.parametrize("caminho", CAMINHOS_SIMPLES)
def test_cadastro_simples_validacoes(client, caminho):
    url = f"/api/{caminho}"
    assert client.post(url, json={"nome": "   "}).status_code == 422
    assert client.post(url, json={"nome": "x" * 151}).status_code == 422
    assert client.get(f"{url}/99999").status_code == 404
    assert client.patch(f"{url}/99999", json={"ativo": False}).status_code == 404


def test_nao_existe_delete(client):
    assert client.delete("/api/categorias/1").status_code == 405


def test_busca_por_nome(client):
    nomes = [c["nome"] for c in client.get("/api/categorias", params={"busca": "RH"}).json()]
    assert nomes == ["RH - Comissões", "RH - Folha de Pagamento", "RH - Saúde e Segurança"]


def test_lista_ordenada_por_nome(client):
    nomes = [c["nome"] for c in client.get("/api/canais").json()]
    assert nomes == sorted(nomes)


# ----------------------------------------------------------------------------
# Sub-categorias
# ----------------------------------------------------------------------------

def _id_categoria(client, nome):
    return next(c["id"] for c in client.get("/api/categorias").json() if c["nome"] == nome)


def test_sub_categoria_filtra_por_categoria(client):
    chatbot = _id_categoria(client, "ChatBot")
    subs = client.get("/api/sub-categorias", params={"categoria_id": chatbot}).json()
    assert len(subs) == 6
    assert {s["categoria_nome"] for s in subs} == {"ChatBot"}


def test_sub_categoria_unica_dentro_da_categoria(client):
    duvidas = _id_categoria(client, "DÚVIDAS")
    backlog = _id_categoria(client, "Backlog")
    assert client.post("/api/sub-categorias", json={"categoria_id": duvidas, "nome": "BI"}).status_code == 409
    # mesmo nome em outra categoria pode
    r = client.post("/api/sub-categorias", json={"categoria_id": backlog, "nome": "BI"})
    assert r.status_code == 201
    assert r.json()["categoria_nome"] == "Backlog"


def test_sub_categoria_com_categoria_inexistente(client):
    assert client.post("/api/sub-categorias", json={"categoria_id": 999, "nome": "X"}).status_code == 404


# ----------------------------------------------------------------------------
# Status
# ----------------------------------------------------------------------------

def _status(client, nome):
    return next(s for s in client.get("/api/status").json() if s["nome"] == nome)


def test_status_lista_em_ordem_com_regras_de_sla(client):
    lista = client.get("/api/status").json()
    assert [s["ordem"] for s in lista] == sorted(s["ordem"] for s in lista)
    assert _status(client, "Aguardando Cliente")["pausa_sla"] is True
    assert _status(client, "Resolvido")["encerra"] is True
    assert _status(client, "Andamento")["pausa_sla"] is False


def test_so_um_status_inicial(client):
    andamento = _status(client, "Andamento")
    r = client.patch(f"/api/status/{andamento['id']}", json={"inicial": True})
    assert r.status_code == 200
    iniciais = [s["nome"] for s in client.get("/api/status").json() if s["inicial"]]
    assert iniciais == ["Andamento"]


def test_nao_desmarca_inicial_sem_escolher_outro(client):
    inicial = _status(client, "Aguardando Atendimento")
    assert client.patch(f"/api/status/{inicial['id']}", json={"inicial": False}).status_code == 422
    assert client.patch(f"/api/status/{inicial['id']}", json={"ativo": False}).status_code == 422


def test_status_inicial_precisa_ser_aberto(client):
    pausado = _status(client, "Aguardando Cliente")
    assert client.patch(f"/api/status/{pausado['id']}", json={"inicial": True}).status_code == 422


def test_criar_status_valida_situacao_e_cor(client):
    ok = client.post("/api/status", json={"nome": "Em Teste", "situacao": "P", "cor": "#00AA11", "ordem": 11})
    assert ok.status_code == 201
    assert ok.json()["pausa_sla"] is True
    assert client.post("/api/status", json={"nome": "X", "situacao": "Z"}).status_code == 422
    assert client.post("/api/status", json={"nome": "Y", "situacao": "A", "cor": "vermelho"}).status_code == 422


# ----------------------------------------------------------------------------
# Frases prontas
# ----------------------------------------------------------------------------

def test_frases_da_auto_categoria_incluem_as_gerais(client):
    r = client.post("/api/frases-prontas", json={"nome": "Caixa reiniciado", "texto": "Reiniciamos o caixa.",
                                                 "auto_categoria_id": 2})
    assert r.status_code == 201
    nomes = {f["nome"] for f in client.get("/api/frases-prontas", params={"auto_categoria_id": 2}).json()}
    assert nomes == {"Caixa reiniciado", "Aguardando resposta do solicitante"}
    nomes_ac1 = {f["nome"] for f in client.get("/api/frases-prontas", params={"auto_categoria_id": 1}).json()}
    assert nomes_ac1 == {"Aguardando resposta do solicitante"}


def test_frase_com_auto_categoria_inexistente(client):
    r = client.post("/api/frases-prontas", json={"nome": "X", "texto": "Y", "auto_categoria_id": 999})
    assert r.status_code == 404


# ----------------------------------------------------------------------------
# Unidades
# ----------------------------------------------------------------------------

def test_unidade_ciclo(client):
    r = client.post("/api/unidades", json={"codigo": "072", "nome": "Loja Leblon", "marca": "Shoulder",
                                           "email": "leblon@exemplo.com"})
    assert r.status_code == 201
    uid = r.json()["id"]
    assert client.post("/api/unidades", json={"codigo": "072", "nome": "Outra"}).status_code == 409
    assert client.post("/api/unidades", json={"codigo": "073", "nome": "X", "email": "invalido"}).status_code == 422
    assert [u["codigo"] for u in client.get("/api/unidades", params={"busca": "leblon"}).json()] == ["072"]
    r = client.patch(f"/api/unidades/{uid}", json={"email": None})
    assert r.json()["email"] is None


# ----------------------------------------------------------------------------
# Prioridades
# ----------------------------------------------------------------------------

@pytest.mark.parametrize("impacto, urgencia, esperado", [
    (3, 3, "Crítica"), (3, 2, "Alta"), (2, 3, "Alta"), (2, 2, "Média"), (1, 2, "Baixa"), (1, 1, "Planejada"),
])
def test_calcular_prioridade(client, impacto, urgencia, esperado):
    r = client.get("/api/prioridades/calcular", params={"impacto": impacto, "urgencia": urgencia})
    assert r.json()["nome"] == esperado


def test_matriz_completa(client):
    assert len(client.get("/api/prioridades/matriz").json()) == 9
    assert client.get("/api/prioridades/calcular", params={"impacto": 4, "urgencia": 1}).status_code == 422
