"""API de chamados. Usuários da carga inicial: 1 = admin, 2 = operador (grupo Sistemas), 3 = loja.
Auto-categorias: 1 = Linx/Sistemas (Baixa x Média), 2 = Caixas/Redes Lojas (Alta x Alta),
3 = Programas/Software (4 campos extras de TI), 4 = Cabine Compras (6 campos), 5 = Cabine Venda (1 lista obrigatória)."""

import re

import pytest

from app.config import get_settings

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


@pytest.fixture(autouse=True)
def anexos_em_pasta_temporaria(tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "anexos_dir", str(tmp_path / "uploads"))


def _id(client, rota, nome, headers=ADMIN):
    return next(i["id"] for i in client.get(f"/api/{rota}", headers=headers).json() if i["nome"] == nome)


def abrir(client, headers=LOJA, **dados):
    corpo = {"auto_categoria_id": 2, "descricao": "Caixa 2 não abre"} | dados
    r = client.post("/api/chamados", json=corpo, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


ANDAMENTO = 2  # status "Andamento" do seed


def interagir(client, chamado_id, headers=OPERADOR, esperado=201, **dados):
    r = client.post(f"/api/chamados/{chamado_id}/interacoes", json=dados, headers=headers)
    assert r.status_code == esperado, r.text
    return r.json()


def detalhe(client, chamado_id, headers=OPERADOR):
    r = client.get(f"/api/chamados/{chamado_id}", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------------------------
# Identificação
# ---------------------------------------------------------------------------

def test_sem_usuario_retorna_401(client):
    assert client.get("/api/chamados").status_code == 401
    assert client.get("/api/chamados", headers={"X-Usuario-Id": "999"}).status_code == 401


def test_usuario_atual(client):
    assert client.get("/api/usuarios/eu", headers=LOJA).json()["perfil"] == "S"
    assert client.get("/api/usuarios", headers=LOJA).status_code == 403
    ops = client.get("/api/usuarios", params={"grupo_id": 1}, headers=OPERADOR).json()
    assert [u["nome"] for u in ops] == ["Operador Teste"]


# ---------------------------------------------------------------------------
# Abrir
# ---------------------------------------------------------------------------

def test_loja_abre_pelo_catalogo(client):
    c = abrir(client)
    assert re.fullmatch(r"\d{4}-\d{6}", c["codigo"])
    assert c["assunto"] == "TI - PAROU DE FUNCIONAR - CAIXAS ON-LINE"
    assert c["grupo"]["nome"] == "Redes Lojas"
    assert c["prioridade"]["nome"] == "Crítica"
    assert c["status"]["nome"] == "Aguardando Atendimento"
    assert c["canal"]["nome"] == "Portal do Solicitante"
    assert c["unidade"]["codigo"] == "001"
    assert c["operador"] is None
    assert c["criado_em"].endswith("Z")
    assert c["logs"] == []  # solicitante não vê o log
    assert [l["acao"] for l in detalhe(client, c["id"])["logs"]] == ["CRIADO"]


def test_codigos_sequenciais(client):
    a, b = abrir(client)["codigo"], abrir(client)["codigo"]
    assert int(b[5:]) == int(a[5:]) + 1


def test_abrir_exige_assunto_ou_catalogo(client):
    r = client.post("/api/chamados", json={"descricao": "x"}, headers=LOJA)
    assert r.status_code == 422


def test_abrir_com_assunto_livre_fica_sem_classificacao(client):
    c = abrir(client, auto_categoria_id=None, assunto="Impressora sem tinta")
    assert c["grupo"] is None
    assert c["prioridade"]["nome"] == "Planejada"  # baixa x baixa
    nao_cat = client.get("/api/chamados", params={"aba": "nao_categorizados"}, headers=OPERADOR).json()
    assert [i["id"] for i in nao_cat["itens"]] == [c["id"]]


def test_assunto_livre_vai_para_a_area_escolhida(client):
    c = abrir(client, auto_categoria_id=None, assunto="Impressora sem tinta", grupo_id=1, categoria_id=1)
    assert c["grupo"]["id"] == 1
    assert c["categoria"] is None  # o resto da classificação continua com o operador
    # com assunto do catálogo, quem manda é o assunto
    c = abrir(client, grupo_id=6)
    assert c["grupo"]["id"] != 6


def test_operador_abre_em_nome_da_loja(client):
    c = abrir(client, headers=OPERADOR, solicitante_id=3, impacto=1, urgencia=1)
    assert c["solicitante"]["id"] == 3
    assert c["aberto_por"]["id"] == 2
    assert c["canal"]["nome"] == "Internamente"
    assert c["prioridade"]["nome"] == "Planejada"  # informado sobrepõe o catálogo
    # e a loja enxerga o chamado
    assert detalhe(client, c["id"], LOJA)["id"] == c["id"]


def _campos(client, ac_id):
    item = next(i for i in client.get("/api/catalogo", headers=LOJA).json() if i["id"] == ac_id)
    return {c["nome"]: c["id"] for c in item["campos_extras"]}


def _post(client, corpo, headers=LOJA):
    return client.post("/api/chamados", json={"descricao": "x"} | corpo, headers=headers)


def test_campos_extras_gravados_e_devolvidos_na_ordem(client):
    c = _campos(client, 4)
    respostas = {c["Número do pedido"]: " 123 ", c["Data de Vencimento"]: "2026-12-30",
                 c["Solicitação (Compra/Risco)"]: "Projeto", c["Informe a quantidade de documentos em anexo"]: "2"}
    r = _post(client, {"auto_categoria_id": 4, "campos_extras": {str(k): v for k, v in respostas.items()}})
    assert r.status_code == 201, r.text
    valores = [(x["nome"], x["valor"]) for x in r.json()["campos_extras"]]
    assert valores == [("Data de Vencimento", "2026-12-30"), ("Informe a quantidade de documentos em anexo", "2"),
                       ("Solicitação (Compra/Risco)", "Projeto"), ("Número do pedido", "123")]
    # a loja vê as próprias respostas
    assert len(detalhe(client, r.json()["id"], headers=LOJA)["campos_extras"]) == 4


@pytest.mark.parametrize("ac_id, campo, valor, trecho", [
    (5, "Tipo de Solicitação - Faturamento", "Serviço", "não é uma opção"),
    (5, "Tipo de Solicitação - Faturamento", ["Ativo", "Outros"], "aceita um só valor"),
    (4, "Data de Vencimento", "30/12/2026", "Data inválida"),
    (3, "Contato telefônico", "11 9999-0000", "só números"),
])
def test_campos_extras_invalidos(client, ac_id, campo, valor, trecho):
    c = _campos(client, ac_id)
    respostas = {} if valor is None else {str(c[campo]): valor}
    r = _post(client, {"auto_categoria_id": ac_id, "campos_extras": respostas})
    assert r.status_code == 422 and trecho in r.text, r.text


def test_campos_extras_nao_sao_exigidos(client):
    # o assunto 5 tem uma lista obrigatória, mas a tela não pede mais os campos extras
    r = _post(client, {"auto_categoria_id": 5})
    assert r.status_code == 201, r.text
    assert detalhe(client, r.json()["id"], headers=LOJA)["campos_extras"] == []


def test_campo_extra_de_outro_assunto_recusado(client):
    alheio = _campos(client, 4)["Fornecedor"]
    r = _post(client, {"auto_categoria_id": 3, "campos_extras": {str(alheio): "ACME"}})
    assert r.status_code == 422 and "não pertencem ao assunto" in r.text
    r = _post(client, {"assunto": "Livre", "campos_extras": {str(alheio): "ACME"}})
    assert r.status_code == 422


def test_campos_extras_vazios_nao_sao_gravados(client):
    c = _campos(client, 3)
    r = _post(client, {"auto_categoria_id": 3, "campos_extras": {str(c["Nome do Solicitante"]): "  "}})
    assert r.status_code == 201 and r.json()["campos_extras"] == []


def test_catalogo_inexistente(client):
    r = client.post("/api/chamados", json={"auto_categoria_id": 99, "descricao": "x"}, headers=LOJA)
    assert r.status_code == 422


# ---------------------------------------------------------------------------
# Visibilidade e lista
# ---------------------------------------------------------------------------

def test_loja_so_ve_os_proprios(client):
    da_loja = abrir(client)
    do_operador = abrir(client, headers=OPERADOR)  # solicitante = o próprio operador
    ids = [i["id"] for i in client.get("/api/chamados", headers=LOJA).json()["itens"]]
    assert ids == [da_loja["id"]]
    assert client.get(f"/api/chamados/{do_operador['id']}", headers=LOJA).status_code == 404


def test_abas_e_contadores(client):
    a, b = abrir(client), abrir(client)
    r = client.post(f"/api/chamados/{a['id']}/assumir", headers=OPERADOR)
    assert r.json()["operador"]["id"] == 2

    def ids(aba):
        return {i["id"] for i in client.get("/api/chamados", params={"aba": aba}, headers=OPERADOR).json()["itens"]}

    assert ids("em_aberto") == {a["id"], b["id"]}
    assert ids("meus") == {a["id"]}
    assert ids("na_fila") == {b["id"]}

    cont = client.get("/api/chamados/contadores", headers=OPERADOR).json()
    assert (cont["em_aberto"], cont["meus"], cont["na_fila"]) == (2, 1, 1)
    assert cont["por_status"] == {"Aguardando Atendimento": 2}


def test_assumir_so_operador(client):
    c = abrir(client)
    assert client.post(f"/api/chamados/{c['id']}/assumir", headers=LOJA).status_code == 403


def test_busca_e_paginacao(client):
    chamados = [abrir(client) for _ in range(3)]
    r = client.get("/api/chamados", params={"busca": chamados[1]["codigo"]}, headers=OPERADOR).json()
    assert [i["id"] for i in r["itens"]] == [chamados[1]["id"]]

    p1 = client.get("/api/chamados", params={"tamanho": 2}, headers=OPERADOR).json()
    p2 = client.get("/api/chamados", params={"tamanho": 2, "pagina": 2}, headers=OPERADOR).json()
    assert p1["total"] == 3 and len(p1["itens"]) == 2 and len(p2["itens"]) == 1
    assert p1["itens"][0]["id"] == chamados[-1]["id"]  # mais recente primeiro


# ---------------------------------------------------------------------------
# Interações
# ---------------------------------------------------------------------------

def test_loja_so_envia_mensagem(client):
    c = abrir(client)
    interagir(client, c["id"], LOJA, texto="Segue o print")
    interagir(client, c["id"], LOJA, esperado=403, texto="x", status_id=1)
    interagir(client, c["id"], LOJA, esperado=403, texto="x", publica=False)


def test_interacao_vazia(client):
    c = abrir(client)
    interagir(client, c["id"], esperado=422)


def test_primeira_resposta_marca_primeiro_atendimento(client):
    c = abrir(client)
    interagir(client, c["id"], texto="nota", publica=False)
    assert detalhe(client, c["id"])["primeiro_atendimento_em"] is None  # nota interna não conta
    interagir(client, c["id"], texto="Estamos verificando", status_id=ANDAMENTO)
    assert detalhe(client, c["id"])["primeiro_atendimento_em"] is not None


def test_nota_interna_invisivel_para_loja(client):
    c = abrir(client)
    interagir(client, c["id"], texto="pública", status_id=ANDAMENTO)
    interagir(client, c["id"], texto="interna", publica=False)
    assert [i["texto"] for i in detalhe(client, c["id"], LOJA)["interacoes"]] == ["pública"]
    assert len(detalhe(client, c["id"])["interacoes"]) == 2


def test_frase_pronta_preenche_texto(client):
    c = abrir(client)
    i = interagir(client, c["id"], frase_pronta_id=1, status_id=ANDAMENTO)
    assert i["texto"].startswith("Olá! Estamos aguardando")


def test_mudar_status(client):
    c = abrir(client)
    aguardando = _id(client, "status", "Aguardando Cliente")
    i = interagir(client, c["id"], status_id=aguardando, texto="Pode mandar um print?")
    assert (i["status_anterior"]["nome"], i["status"]["nome"]) == ("Aguardando Atendimento", "Aguardando Cliente")
    log = [l["acao"] for l in detalhe(client, c["id"])["logs"]]
    assert "STATUS" in log


def test_finalizar_exige_causa_e_bloqueia_loja(client):
    c = abrir(client)
    resolvido = _id(client, "status", "Resolvido")
    interagir(client, c["id"], esperado=422, status_id=resolvido)
    interagir(client, c["id"], status_id=resolvido, causa_id=_id(client, "causas", "Falha Sistêmica"),
              texto="Caixa reiniciado")

    d = detalhe(client, c["id"])
    assert d["status"]["situacao"] == "F"
    assert d["resolvido_em"] is not None
    assert d["causa"]["nome"] == "Falha Sistêmica"
    assert d["resolvido_primeiro_contato"] is True  # ninguém tinha respondido antes

    interagir(client, c["id"], LOJA, esperado=422, texto="Voltou a dar erro")
    interagir(client, c["id"], esperado=422, texto="mais uma")  # operador também precisa reabrir
    encerrados = client.get("/api/chamados", params={"aba": "encerrados"}, headers=OPERADOR).json()
    assert [i["id"] for i in encerrados["itens"]] == [c["id"]]


def test_fcr_falso_quando_ja_houve_resposta(client):
    c = abrir(client)
    interagir(client, c["id"], texto="Verificando", status_id=ANDAMENTO)
    interagir(client, c["id"], status_id=_id(client, "status", "Resolvido"),
              causa_id=_id(client, "causas", "Melhoria"))
    assert detalhe(client, c["id"])["resolvido_primeiro_contato"] is False


def test_causa_so_ao_finalizar(client):
    c = abrir(client)
    interagir(client, c["id"], esperado=422, texto="x", causa_id=1)


def test_reabrir(client):
    c = abrir(client)
    interagir(client, c["id"], status_id=_id(client, "status", "Resolvido"), causa_id=1)
    interagir(client, c["id"], status_id=_id(client, "status", "Andamento"), texto="Reabrindo")
    d = detalhe(client, c["id"])
    assert d["resolvido_em"] is None and d["causa"] is None
    assert "REABERTO" in [l["acao"] for l in d["logs"]]


def test_cancelar(client):
    c = abrir(client)
    interagir(client, c["id"], status_id=_id(client, "status", "Cancelado"), texto="Aberto por engano")
    assert detalhe(client, c["id"])["cancelado_em"] is not None


def test_status_desativado_recusado(client):
    c = abrir(client)
    pendente = _id(client, "status", "Pendente")
    assert client.patch(f"/api/status/{pendente}", json={"ativo": False}, headers=ADMIN).status_code == 200
    interagir(client, c["id"], esperado=422, status_id=pendente)


# ---------------------------------------------------------------------------
# Transferência
# ---------------------------------------------------------------------------

def test_transferir_para_operador_do_grupo(client):
    c = abrir(client)  # Redes Lojas
    sistemas = _id(client, "grupos", "Sistemas")
    i = interagir(client, c["id"], transferir_grupo_id=sistemas, transferir_operador_id=2, texto="Com Sistemas")
    assert i["transferido_grupo"]["nome"] == "Sistemas"
    d = detalhe(client, c["id"])
    assert (d["grupo"]["nome"], d["operador"]["id"]) == ("Sistemas", 2)
    assert "TRANSFERENCIA" in [l["acao"] for l in d["logs"]]


def test_transferir_para_operador_fora_do_grupo(client):
    c = abrir(client)
    interagir(client, c["id"], esperado=422, transferir_grupo_id=_id(client, "grupos", "Negócios"),
              transferir_operador_id=2)


def test_transferir_para_quem_nao_e_operador(client):
    c = abrir(client)
    interagir(client, c["id"], esperado=422, transferir_operador_id=3)


def test_trocar_grupo_volta_para_fila(client):
    c = abrir(client)
    client.post(f"/api/chamados/{c['id']}/assumir", headers=OPERADOR)
    interagir(client, c["id"], transferir_grupo_id=_id(client, "grupos", "Negócios"))
    assert detalhe(client, c["id"])["operador"] is None


# ---------------------------------------------------------------------------
# Classificação, comentários
# ---------------------------------------------------------------------------

def test_reclassificar_recalcula_prioridade(client):
    c = abrir(client)  # Alta x Alta = Crítica
    r = client.patch(f"/api/chamados/{c['id']}", json={"impacto": 1, "urgencia": 2}, headers=OPERADOR)
    assert r.status_code == 200
    assert r.json()["prioridade"]["nome"] == "Baixa"
    log = next(l for l in r.json()["logs"] if l["acao"] == "CATEGORIZACAO")
    assert '"prioridade_id": 1' in log["detalhe"] and '"prioridade_id": 4' in log["detalhe"]
    assert client.patch(f"/api/chamados/{c['id']}", json={"impacto": 3}, headers=LOJA).status_code == 403


def test_trocar_categoria_limpa_sub_categoria_de_outra(client):
    c = abrir(client, headers=OPERADOR, auto_categoria_id=None, assunto="Dúvida BI",
              categoria_id=_id(client, "categorias", "DÚVIDAS"))
    bi = next(s["id"] for s in client.get("/api/sub-categorias", headers=ADMIN).json() if s["nome"] == "BI")
    client.patch(f"/api/chamados/{c['id']}", json={"sub_categoria_id": bi}, headers=OPERADOR)
    r = client.patch(f"/api/chamados/{c['id']}", json={"categoria_id": _id(client, "categorias", "Backlog")},
                     headers=OPERADOR)
    assert r.json()["sub_categoria"] is None
    # sub-categoria de outra categoria é recusada
    assert client.patch(f"/api/chamados/{c['id']}", json={"sub_categoria_id": bi},
                        headers=OPERADOR).status_code == 422


def test_comentario_interno(client):
    c = abrir(client)
    r = client.post(f"/api/chamados/{c['id']}/comentarios", json={"texto": "Vê isso", "mencionar_ids": [1, 1]},
                    headers=OPERADOR)
    assert r.status_code == 201
    assert [m["id"] for m in r.json()["mencionados"]] == [1]
    assert client.post(f"/api/chamados/{c['id']}/comentarios", json={"texto": "x", "mencionar_ids": [3]},
                       headers=OPERADOR).status_code == 422
    assert client.post(f"/api/chamados/{c['id']}/comentarios", json={"texto": "x"}, headers=LOJA).status_code == 403
    assert detalhe(client, c["id"], LOJA)["comentarios"] == []
    assert len(detalhe(client, c["id"])["comentarios"]) == 1


# ---------------------------------------------------------------------------
# Anexos
# ---------------------------------------------------------------------------

def _enviar(client, chamado_id, conteudo=b"print", headers=LOJA, **form):
    return client.post(f"/api/chamados/{chamado_id}/anexos", headers=headers,
                       files={"arquivo": ("erro caixa.png", conteudo, "image/png")}, data=form)


def test_anexo_enviar_e_baixar(client):
    c = abrir(client)
    r = _enviar(client, c["id"])
    assert r.status_code == 201, r.text
    a = r.json()
    assert (a["nome_arquivo"], a["tamanho_bytes"]) == ("erro caixa.png", 5)

    baixado = client.get(f"/api/anexos/{a['id']}", headers=LOJA)
    assert baixado.status_code == 200 and baixado.content == b"print"
    assert detalhe(client, c["id"])["total_anexos"] == 1
    item = client.get("/api/chamados", headers=OPERADOR).json()["itens"][0]
    assert item["total_anexos"] == 1


def _enviar_nome(client, chamado_id, nome, tipo="image/png"):
    return client.post(f"/api/chamados/{chamado_id}/anexos", headers=LOJA,
                       files={"arquivo": (nome, b"x", tipo)})


def test_anexo_download_com_cabecalhos_seguros(client):
    c = abrir(client)
    a = _enviar_nome(client, c["id"], "relatório.pdf", "text/html").json()
    r = client.get(f"/api/anexos/{a['id']}", headers=LOJA)
    assert r.headers["content-type"] == "application/pdf"  # não vem do cliente
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["content-disposition"].startswith("attachment;")
    assert "filename*=UTF-8''relat%C3%B3rio.pdf" in r.headers["content-disposition"]


def test_anexo_xml_de_nfe_aceito_como_attachment(client):
    c = abrir(client)
    a = _enviar_nome(client, c["id"], "nfe.XML", "text/html")
    assert a.status_code == 201, a.text
    r = client.get(f"/api/anexos/{a.json()['id']}", headers=LOJA)
    assert r.headers["content-type"] == "application/xml"
    assert r.headers["content-disposition"].startswith("attachment;")
    assert r.headers["x-content-type-options"] == "nosniff"


def test_anexo_extensao_desconhecida_vira_octet_stream(client):
    c = abrir(client)
    a = _enviar_nome(client, c["id"], "dados.xyz", "text/html").json()
    r = client.get(f"/api/anexos/{a['id']}", headers=LOJA)
    assert r.headers["content-type"] == "application/octet-stream"


def test_anexo_nome_sem_aspas_nem_quebra_de_linha_no_cabecalho():
    from app.services.anexos_seguranca import cabecalhos_download
    h = cabecalhos_download('a"b\r\nX-Evil: 1.pdf')["Content-Disposition"]
    assert "\r" not in h and "\n" not in h and h.count('"') == 2


@pytest.mark.parametrize("nome", ["a.html", "A.HTM", "b.svg", "c.xhtml", "d.js", "e.exe", "f.bat", "g.cmd",
                                  "h.ps1", "i.vbs", "j.msi", "k.scr", "l.jar", "m.hta", "n.Exe",
                                  "relatorio.pdf.exe", "foto.png.HTML", "x.exe.pdf", "x.exe."])
def test_anexo_extensao_perigosa_recusada(client, nome):
    c = abrir(client)
    r = _enviar_nome(client, c["id"], nome)
    assert r.status_code == 422 and "não são permitidos" in r.json()["detail"]
    assert detalhe(client, c["id"])["anexos"] == []


def test_anexo_nome_com_path_traversal_fica_so_no_nome(client, tmp_path):
    c = abrir(client)
    for nome in ("../../evil.txt", "..\\..\\evil2.txt"):
        r = _enviar_nome(client, c["id"], nome)
        assert r.status_code == 201, r.text
        assert "/" not in r.json()["nome_arquivo"] and "\\" not in r.json()["nome_arquivo"]
    arquivos = [p for p in tmp_path.rglob("*") if p.is_file()]
    assert len(arquivos) == 2
    assert all((tmp_path / "uploads" / str(c["id"])) == p.parent for p in arquivos)
    assert not (tmp_path / "evil.txt").exists()


def test_anexo_maior_que_20mb(client):
    c = abrir(client)
    r = _enviar(client, c["id"], b"0" * (20 * 1024 * 1024 + 1))
    assert r.status_code == 413
    assert detalhe(client, c["id"])["anexos"] == []


def test_anexo_de_nota_interna_invisivel_para_loja(client):
    c = abrir(client)
    nota = interagir(client, c["id"], texto="log do servidor", publica=False)
    a = _enviar(client, c["id"], headers=OPERADOR, interacao_id=str(nota["id"])).json()
    assert client.get(f"/api/anexos/{a['id']}", headers=LOJA).status_code == 404
    assert detalhe(client, c["id"], LOJA)["anexos"] == []
    assert client.get(f"/api/anexos/{a['id']}", headers=OPERADOR).status_code == 200


def test_anexo_de_chamado_alheio(client):
    c = abrir(client, headers=OPERADOR)
    assert _enviar(client, c["id"]).status_code == 404


def test_resposta_do_operador_exige_status(client):
    c = abrir(client)
    r = interagir(client, c["id"], esperado=422, texto="Oi")
    assert "status" in r["detail"]
    # o mesmo status serve (fica como está); comentário interno e transferência não pedem
    interagir(client, c["id"], texto="Oi", status_id=1)
    assert detalhe(client, c["id"])["status"]["nome"] == "Aguardando Atendimento"
    interagir(client, c["id"], texto="nota", publica=False)
    # o solicitante continua respondendo sem status
    interagir(client, c["id"], headers=LOJA, texto="Obrigado")
