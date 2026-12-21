"""Sugestão da IA. A IA é simulada: os testes não chamam a API da Anthropic.
Nos testes o grupo liberado é "Sistemas" (auto-categoria 1 do seed; operador 2 está nele)
e o banco consultado é o DW de demonstração, criado numa pasta temporária."""

import json
from types import SimpleNamespace as NS

import pytest
from sqlalchemy import text

from app.scripts import demo_dw
from app.config import get_settings
from app.services import ia_banco
from app.services import ia_sugestao as ia

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}

SUGESTAO = {
    "resumo": "Painel de vendas sem dados de ontem.",
    "causas": [{"causa": "A carga de vendas falhou", "evidencia": "etl_execucao: FALHA às 03:00 (timeout Linx)", "probabilidade": "alta"}],
    "ja_ocorreu": {"ocorreu": False, "chamados": [], "comentario": "Primeira vez."},
    "passos": ["Rodar a carga de novo"],
    "resposta_sugerida": "Olá! Já estamos verificando a carga do painel.",
    "confianca": "alta",
}


@pytest.fixture(autouse=True)
def ia_configurada(monkeypatch, tmp_path):
    arquivo = tmp_path / "dw.db"
    demo_dw.criar(arquivo)
    config = get_settings()
    monkeypatch.setattr(config, "ia_grupos", ["Sistemas"])
    monkeypatch.setattr(config, "ia_habilitada", True)
    monkeypatch.setattr(config, "ia_bancos", {"dw": f"sqlite:///{arquivo.as_posix()}"})
    monkeypatch.setattr(config, "ia_tabelas", {})
    yield
    for motor in [ia_banco.motor(u) for u in config.ia_bancos.values()]:
        motor.dispose()
    ia_banco.motor.cache_clear()  # solta o arquivo temporário


def _id(client, rota, nome):
    return next(i["id"] for i in client.get(f"/api/{rota}", headers=ADMIN).json() if i["nome"] == nome)


def abrir(client, descricao, auto_categoria_id=1):
    r = client.post("/api/chamados", json={"auto_categoria_id": auto_categoria_id, "descricao": descricao}, headers=LOJA)
    assert r.status_code == 201, r.text
    return r.json()


def resolver(client, chamado_id, texto):
    r = client.post(f"/api/chamados/{chamado_id}/interacoes", headers=OPERADOR, json={
        "status_id": _id(client, "status", "Resolvido"), "causa_id": _id(client, "causas", "Falha Sistêmica"), "texto": texto})
    assert r.status_code == 201, r.text


def resposta(stop_reason, *blocos):
    return NS(stop_reason=stop_reason, content=list(blocos),
              usage=NS(input_tokens=1000, output_tokens=200, cache_read_input_tokens=0, cache_creation_input_tokens=0))


def pedido(id_, nome, **entrada):
    return NS(type="tool_use", id=id_, name=nome, input=entrada)


def texto(conteudo):
    return NS(type="text", text=conteudo)


class IaFalsa:
    """Devolve as respostas na ordem e guarda (uma cópia de) o que recebeu."""

    def __init__(self, *respostas):
        self.respostas = list(respostas)
        self.chamadas = []
        self.beta = NS(messages=NS(create=self._criar))

    def _criar(self, **kwargs):
        self.chamadas.append(json.loads(json.dumps(kwargs, default=lambda o: getattr(o, "__dict__", str(o)))))
        return self.respostas.pop(0)

    def resultado(self, chamada, i=0):
        """O i-ésimo resultado de consulta que a IA recebeu na chamada `chamada`."""
        return self.chamadas[chamada]["messages"][-1]["content"][i]


@pytest.fixture
def ia_falsa(monkeypatch):
    def instalar(*respostas):
        falsa = IaFalsa(*respostas)
        monkeypatch.setattr(ia, "novo_cliente", lambda: falsa)
        return falsa
    return instalar


def test_investiga_no_banco_e_ve_se_ja_ocorreu(client, ia_falsa):
    antigo = abrir(client, "Relatório de vendas do Linx não atualiza")
    resolver(client, antigo["id"], "A carga noturna travou; rodamos de novo.")
    abrir(client, "Caixa 2 não liga", auto_categoria_id=2)  # outro grupo: a IA não pode ver
    novo = abrir(client, "Relatório de vendas parado desde ontem")

    sql = "select rotina, inicio, status, mensagem from etl_execucao where status = 'FALHA' order by inicio desc limit 1"
    falsa = ia_falsa(
        resposta("tool_use", pedido("t1", "listar_tabelas", banco="dw", filtro="")),
        resposta("tool_use", pedido("t2", "consultar_banco", banco="dw", objetivo="Falhas recentes das cargas", sql=sql),
                 pedido("t3", "ocorreu_antes", palavras=["vendas", "carga"])),
        resposta("end_turn", texto(json.dumps(SUGESTAO | {"ja_ocorreu": {
            "ocorreu": True, "chamados": [antigo["codigo"], "9999-000001"], "comentario": "Mesmo erro há 20 dias."}}))),
    )
    r = client.post(f"/api/chamados/{novo['id']}/sugestao-ia", headers=OPERADOR)
    assert r.status_code == 201, r.text
    s = r.json()

    # o que a IA recebeu de volta
    tabelas = json.loads(falsa.resultado(1)["content"])
    assert {t["tabela"] for t in tabelas["tabelas"]} >= {"etl_execucao", "controle_carga", "bpm_instancia"}
    consulta = json.loads(falsa.resultado(2, i=0)["content"])
    assert consulta["colunas"] == ["rotina", "inicio", "status", "mensagem"]
    assert consulta["linhas"][0][2] == "FALHA" and "LINX_PROD" in consulta["linhas"][0][3]
    antes = json.loads(falsa.resultado(2, i=1)["content"])
    assert [c["codigo"] for c in antes["chamados"]] == [antigo["codigo"]]  # sem outro grupo nem o próprio
    assert "solucao" not in antes["chamados"][0] and "rodamos" not in json.dumps(antes)  # só se ocorreu, sem a solução
    assert antes["chamados"][0]["causa_registrada"] == "Falha Sistêmica"

    # pedido bem montado
    primeira = falsa.chamadas[0]
    assert primeira["model"] == get_settings().ia_modelo
    assert {f["name"] for f in primeira["tools"]} == {"listar_tabelas", "consultar_banco", "ocorreu_antes"}
    assert "dw (sqlite)" in primeira["system"]
    assert "@" not in primeira["messages"][0]["content"]

    # resposta: causas com evidência, links só para chamados que existem, consultas registradas
    assert s["causas"][0]["probabilidade"] == "alta"
    assert s["ja_ocorreu"]["links"] == [{"id": antigo["id"], "codigo": antigo["codigo"]}]
    assert s["consultas_feitas"] == [{"banco": "dw", "objetivo": "Falhas recentes das cargas", "sql": sql, "linhas": 1, "erro": None}]
    assert s["consultas"] == 3 and float(s["custo_usd"]) > 0

    situacao = client.get(f"/api/chamados/{novo['id']}/sugestao-ia", headers=OPERADOR).json()
    assert situacao["disponivel"] and situacao["sugestao"]["id"] == s["id"]
    assert client.post(f"/api/sugestoes-ia/{s['id']}/avaliacao", json={"util": True}, headers=OPERADOR).json()["util"] is True
    assert client.get("/api/sugestoes-ia/resumo", headers=OPERADOR).json() | {"custo_usd": 0} == {
        "total": 1, "uteis": 1, "nao_uteis": 0, "custo_usd": 0}


def test_tentativa_de_gravar_volta_como_erro_e_nada_muda(client, ia_falsa):
    c = abrir(client, "Painel não abre")
    falsa = ia_falsa(
        resposta("tool_use", pedido("t1", "consultar_banco", banco="dw", objetivo="x", sql="DELETE FROM etl_execucao")),
        resposta("tool_use", pedido("t2", "consultar_banco", banco="rh", objetivo="x", sql="select 1")),
        resposta("end_turn", texto(json.dumps(SUGESTAO))),
    )
    r = client.post(f"/api/chamados/{c['id']}/sugestao-ia", headers=OPERADOR)
    assert r.status_code == 201, r.text
    assert falsa.resultado(1)["is_error"] and "Só é permitido consultar" in falsa.resultado(1)["content"]
    assert falsa.resultado(2)["is_error"] and "não existe" in falsa.resultado(2)["content"]
    assert r.json()["consultas_feitas"][0]["erro"].startswith("Só é permitido consultar")
    url = get_settings().ia_bancos["dw"]
    assert ia_banco.executar(url, "select count(*) from etl_execucao")["linhas"][0][0] > 0


@pytest.mark.parametrize("sql, dialeto, ok", [
    ("SELECT TOP 5 * FROM etl.Execucao ORDER BY Inicio DESC", "tsql", True),
    ("WITH x AS (SELECT * FROM etl.Execucao) SELECT * FROM x", "tsql", True),
    ("SELECT a FROM t UNION SELECT a FROM u", "sqlite", True),
    ("DELETE FROM etl.Execucao", "tsql", False),
    ("UPDATE t SET a = 1", "sqlite", False),
    ("SELECT * INTO copia FROM etl.Execucao", "tsql", False),
    ("SELECT 1; DROP TABLE x", "tsql", False),
    ("EXEC xp_cmdshell 'dir'", "tsql", False),
    ("SELECT * FROM OPENROWSET('SQLNCLI', 'x', 'select 1')", "tsql", False),
    ("", "tsql", False),
])
def test_travas_do_sql(sql, dialeto, ok):
    if ok:
        assert ia_banco.validar(sql, dialeto)
    else:
        with pytest.raises(ia_banco.ConsultaRecusada):
            ia_banco.validar(sql, dialeto)


def test_tabelas_liberadas():
    url = get_settings().ia_bancos["dw"]
    liberadas = ["etl_execucao"]
    assert ia_banco.executar(url, "select count(*) from etl_execucao", liberadas)["linhas"][0][0] > 0
    with pytest.raises(ia_banco.ConsultaRecusada, match="bpm_responsavel"):
        ia_banco.executar(url, "select * from bpm_responsavel", liberadas)
    assert [t["tabela"] for t in ia_banco.estrutura(url, liberadas=liberadas)] == ["etl_execucao"]


def test_conexao_da_ia_nao_grava_nem_burlando_as_travas():
    e = ia_banco.motor(get_settings().ia_bancos["dw"])
    with e.connect() as conexao, pytest.raises(Exception, match="readonly|read-only|query_only"):
        conexao.execute(text("DELETE FROM etl_execucao"))


def test_limite_de_linhas():
    r = ia_banco.executar(get_settings().ia_bancos["dw"], "select * from fato_vendas")
    assert len(r["linhas"]) == ia_banco.MAX_LINHAS and r["cortado"] is True


def test_so_operador_e_so_grupos_liberados(client, ia_falsa):
    ia_falsa()
    c = abrir(client, "Caixa 2 não liga", auto_categoria_id=2)  # Redes Lojas
    assert client.post(f"/api/chamados/{c['id']}/sugestao-ia", headers=LOJA).status_code == 403
    assert client.get(f"/api/chamados/{c['id']}/sugestao-ia", headers=OPERADOR).json()["disponivel"] is False
    r = client.post(f"/api/chamados/{c['id']}/sugestao-ia", headers=OPERADOR)
    assert r.status_code == 400 and "Sistemas" in r.json()["detail"]


def test_recusa_e_falta_de_credencial(client, ia_falsa, monkeypatch):
    c = abrir(client, "Painel não abre")
    ia_falsa(resposta("refusal"))
    r = client.post(f"/api/chamados/{c['id']}/sugestao-ia", headers=OPERADOR)
    assert r.status_code == 502 and "não quis" in r.json()["detail"]

    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_AUTH_TOKEN", raising=False)
    sem_login = ia.anthropic.Anthropic(api_key=None, auth_token=None, max_retries=0)
    monkeypatch.setattr(ia, "novo_cliente", lambda: sem_login)
    r = client.post(f"/api/chamados/{c['id']}/sugestao-ia", headers=OPERADOR)
    assert r.status_code == 503 and "chave" in r.json()["detail"]


def test_limite_de_consultas(client, ia_falsa, monkeypatch):
    monkeypatch.setattr(get_settings(), "ia_max_consultas", 1)
    c = abrir(client, "Painel não abre")
    falsa = ia_falsa(
        resposta("tool_use", pedido("t1", "listar_tabelas", banco="dw", filtro="etl")),
        resposta("tool_use", pedido("t2", "listar_tabelas", banco="dw", filtro="bpm")),
        resposta("end_turn", texto(json.dumps(SUGESTAO))),
    )
    assert client.post(f"/api/chamados/{c['id']}/sugestao-ia", headers=OPERADOR).status_code == 201
    assert falsa.resultado(2)["is_error"] and "Limite" in falsa.resultado(2)["content"]
