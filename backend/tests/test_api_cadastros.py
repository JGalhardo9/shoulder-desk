import pytest

from app.api.cadastros_simples import CADASTROS_SIMPLES

CAMINHOS_SIMPLES = [c[1] for c in CADASTROS_SIMPLES]


@pytest.fixture(autouse=True)
def como_admin(client):
    """Cadastros só são alterados por administrador: estes testes entram como o Admin."""
    client.headers.update({"X-Usuario-Id": "1"})


@pytest.mark.parametrize("cab,codigo", [({}, 401), ({"X-Usuario-Id": "2"}, 403), ({"X-Usuario-Id": "3"}, 403)])
def test_so_admin_altera_cadastros(client, cab, codigo):
    client.headers.pop("X-Usuario-Id")
    for metodo, url, corpo in [("post", "/api/categorias", {"nome": "Nova"}), ("patch", "/api/status/1", {"cor": "#000000"}),
                               ("post", "/api/unidades", {"codigo": "77", "nome": "Loja 77"})]:
        assert getattr(client, metodo)(url, json=corpo, headers=cab).status_code == codigo


def test_qualquer_usuario_le_cadastros(client):
    client.headers.pop("X-Usuario-Id")
    assert client.get("/api/status", headers={"X-Usuario-Id": "3"}).status_code == 200
    assert client.get("/api/status").status_code == 401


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


def _criar(client, rota, **dados):
    r = client.post(f"/api/{rota}", json=dados)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_apagar_cadastro_sem_uso(client):
    cid = _criar(client, "causas", nome="Causa de teste")
    assert client.delete(f"/api/causas/{cid}").status_code == 204
    assert client.get(f"/api/causas/{cid}").status_code == 404


def test_so_admin_apaga(client):
    cid = _criar(client, "causas", nome="Causa de teste")
    assert client.delete(f"/api/causas/{cid}", headers={"X-Usuario-Id": "2"}).status_code == 403


def test_nao_apaga_o_que_esta_em_uso(client):
    # categoria com sub-categorias e auto-categorias: explica onde está em uso
    cat = next(c for c in client.get("/api/categorias").json() if c["nome"] == "TI - PAROU DE FUNCIONAR")
    r = client.delete(f"/api/categorias/{cat['id']}")
    assert r.status_code == 409
    assert "auto-categoria" in r.json()["detail"] and "Desative" in r.json()["detail"]


def test_nao_apaga_canal_do_sistema_nem_status_inicial(client):
    canal = next(c for c in client.get("/api/canais").json() if c["nome"] == "Portal do Solicitante")
    assert client.delete(f"/api/canais/{canal['id']}").status_code == 409
    inicial = next(s for s in client.get("/api/status").json() if s["inicial"])
    assert client.delete(f"/api/status/{inicial['id']}").status_code == 409


def test_apagar_grupo_leva_as_ligacoes_com_operadores(client):
    gid = _criar(client, "grupos", nome="Equipe temporária")
    r = client.patch("/api/usuarios/2", json={"grupos_ids": [gid]})
    assert r.status_code == 200, r.text
    assert client.delete(f"/api/grupos/{gid}").status_code == 204
    assert gid not in client.get("/api/usuarios").json()[1]["grupos_ids"]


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


def test_perfis_de_teste_mostram_o_nome_atual(client):
    assert client.patch("/api/usuarios/2", json={"nome": "Juliano"}, headers={"X-Usuario-Id": "1"}).status_code == 200
    perfis = client.get("/api/auth/perfis-teste").json()
    assert [(p["id"], p["nome"]) for p in perfis] == [(1, "Admin Teste"), (2, "Juliano"), (3, "Loja Teste 01")]
