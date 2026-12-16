"""Aprovações: pedir, aprovar/reprovar (juntos ou em sequência), cancelar, assunto que exige aprovação."""

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}  # equipe Sistemas
LOJA = {"X-Usuario-Id": "3"}


def _grupo(client, nome):
    return next(g["id"] for g in client.get("/api/grupos", headers=ADMIN).json() if g["nome"] == nome)


def gerente(client, nome="Gerente Regional"):
    r = client.post("/api/usuarios", headers=ADMIN, json={"nome": nome, "email": f"{nome.split()[0].lower()}@ex.com"})
    assert r.status_code == 201, r.text
    u = r.json()
    return u["id"], {"X-Usuario-Id": str(u["id"])}


def abrir(client):
    r = client.post("/api/chamados", headers=LOJA, json={
        "assunto": "Compra de notebook", "descricao": "Preciso de um notebook novo",
        "grupo_id": _grupo(client, "Sistemas")})
    assert r.status_code == 201, r.text
    return r.json()


def pedir(client, id_, aprovadores, esperado=201, **extra):
    r = client.post(f"/api/chamados/{id_}/aprovacoes", headers=OPERADOR,
                    json={"aprovadores_ids": aprovadores} | extra)
    assert r.status_code == esperado, r.text
    return r.json()


def decidir(client, id_, headers, aprovado=True, esperado=200, justificativa=None):
    r = client.post(f"/api/chamados/{id_}/aprovacoes/decidir", headers=headers,
                    json={"aprovado": aprovado, "justificativa": justificativa})
    assert r.status_code == esperado, r.text
    return r.json()


def detalhe(client, id_, headers=OPERADOR):
    r = client.get(f"/api/chamados/{id_}", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def avisos(client, headers):
    return [n["texto"] for n in client.get("/api/notificacoes", headers=headers).json()["itens"]]


def test_pedir_pausa_e_aprovador_ve_e_aprova(client):
    c = abrir(client)
    gid, g = gerente(client)
    i = pedir(client, c["id"], [gid], mensagem="Valor acima de R$ 3 mil")
    assert i["texto"] == "Aprovação pedida a Gerente Regional.\nValor acima de R$ 3 mil"
    assert i["status"]["nome"] == "Aguardando Aprovação"
    d = detalhe(client, c["id"])
    assert d["sla_resumo"]["pausado"]
    assert [(a["aprovador"]["nome"], a["decisao"], a["na_vez"]) for a in d["aprovacoes"]] == [
        ("Gerente Regional", None, True)]

    # o gerente (perfil solicitante) é avisado, enxerga o chamado e a lista dele
    assert avisos(client, g) == ["Operador Teste pediu a sua aprovação"]
    assert detalhe(client, c["id"], g)["aprovacoes"][0]["na_vez"]
    minhas = client.get("/api/aprovacoes", headers=g).json()
    assert minhas["pendentes"] == 1 and minhas["itens"][0]["chamado"]["id"] == c["id"]
    assert minhas["itens"][0]["pedido_por"] == "Operador Teste"

    i = decidir(client, c["id"], g)
    assert i["texto"] == "Aprovado por Gerente Regional." and i["status"]["nome"] == "Aguardando Atendimento"
    d = detalhe(client, c["id"])
    assert d["aprovacoes"][0]["decisao"] == "A" and not d["sla_resumo"]["pausado"]
    assert "Seu chamado foi aprovado" in avisos(client, LOJA)
    assert client.get("/api/aprovacoes", headers=g).json()["pendentes"] == 0
    assert len(client.get("/api/aprovacoes", params={"situacao": "decididas"}, headers=g).json()["itens"]) == 1
    # não decide duas vezes
    decidir(client, c["id"], g, esperado=422)


def test_em_sequencia_so_decide_quem_esta_na_vez(client):
    c = abrir(client)
    a_id, a = gerente(client, "Ana Gerente")
    b_id, b = gerente(client, "Bruno Diretor")
    pedir(client, c["id"], [a_id, b_id], sequencial=True)
    assert avisos(client, b) == []  # ainda não é a vez dele
    r = decidir(client, c["id"], b, esperado=422)
    assert "vez" in r["detail"]

    decidir(client, c["id"], a)
    assert detalhe(client, c["id"])["status"]["nome"] == "Aguardando Aprovação"  # falta o segundo
    assert avisos(client, b) == ["Ana Gerente aprovou; agora é a sua vez de aprovar"]
    decidir(client, c["id"], b)
    assert detalhe(client, c["id"])["status"]["nome"] == "Aguardando Atendimento"


def test_reprovar_exige_motivo_e_encerra_o_pedido(client):
    c = abrir(client)
    a_id, a = gerente(client, "Ana Gerente")
    b_id, _ = gerente(client, "Bruno Diretor")
    client.post(f"/api/chamados/{c['id']}/assumir", headers=OPERADOR)
    pedir(client, c["id"], [a_id, b_id])
    decidir(client, c["id"], a, aprovado=False, esperado=422)
    i = decidir(client, c["id"], a, aprovado=False, justificativa="Fora do orçamento")
    assert i["texto"] == "Reprovado por Ana Gerente.\nFora do orçamento"
    assert i["status"]["nome"] == "Andamento"  # tem operador: volta para ele
    d = detalhe(client, c["id"])
    assert [(x["aprovador"]["nome"], x["decisao"]) for x in d["aprovacoes"]] == [("Ana Gerente", "R")]
    assert "Ana Gerente reprovou o pedido" in avisos(client, OPERADOR)
    assert "Seu chamado foi reprovado" in avisos(client, LOJA)


def test_cancelar_e_regras_do_pedido(client):
    c = abrir(client)
    gid, g = gerente(client)
    pedir(client, c["id"], [2], esperado=422)  # o operador não aprova o próprio pedido
    pedir(client, c["id"], [gid])
    pedir(client, c["id"], [gid], esperado=422)  # já tem um em andamento
    # o solicitante não pede nem aprova
    assert client.post(f"/api/chamados/{c['id']}/aprovacoes", headers=LOJA,
                       json={"aprovadores_ids": [gid]}).status_code == 403
    decidir(client, c["id"], LOJA, esperado=422)

    r = client.post(f"/api/chamados/{c['id']}/aprovacoes/cancelar", headers=OPERADOR, json={"motivo": "Não precisa"})
    assert r.status_code == 200 and r.json()["status"]["nome"] == "Aguardando Atendimento"
    assert detalhe(client, c["id"])["aprovacoes"] == []
    # quem não é aprovador nem solicitante não vê o chamado
    _, outro = gerente(client, "Carla Outra")
    assert client.get(f"/api/chamados/{c['id']}", headers=outro).status_code == 404


def test_assunto_que_exige_aprovacao_ja_abre_pedindo(client):
    gid, g = gerente(client)
    ac = client.get("/api/auto-categorias", headers=ADMIN).json()[0]
    r = client.patch(f"/api/auto-categorias/{ac['id']}", headers=ADMIN,
                     json={"exige_aprovacao": True, "aprovadores_ids": [gid]})
    assert r.status_code == 200, r.text
    assert r.json()["aprovadores"] == [{"id": gid, "nome": "Gerente Regional"}]

    c = client.post("/api/chamados", headers=LOJA, json={"auto_categoria_id": ac["id"], "descricao": "x"}).json()
    assert c["status"]["nome"] == "Aguardando Aprovação"
    assert c["aprovacoes"][0]["aprovador"]["id"] == gid
    assert avisos(client, g) == ["Loja Teste 01 pediu a sua aprovação"]
    decidir(client, c["id"], g)
    assert detalhe(client, c["id"])["status"]["nome"] == "Aguardando Atendimento"

    # trocar para sequencial guarda a ordem
    r = client.patch(f"/api/auto-categorias/{ac['id']}", headers=ADMIN,
                     json={"aprovadores_ids": [gid, 1], "aprovacao_sequencial": True})
    assert r.json()["aprovacao_sequencial"] and [x["id"] for x in r.json()["aprovadores"]] == [gid, 1]


def test_resposta_com_status_aguardando_aprovacao_exige_quem_aprova(client):
    c = abrir(client)
    gid, g = gerente(client)
    st = next(s["id"] for s in client.get("/api/status", headers=ADMIN).json() if s["nome"] == "Aguardando Aprovação")
    url = f"/api/chamados/{c['id']}/interacoes"
    r = client.post(url, headers=OPERADOR, json={"texto": "Vou pedir aprovação", "status_id": st})
    assert r.status_code == 422 and "aprovar" in r.json()["detail"]
    # quem aprova sem o status certo também não vale
    assert client.post(url, headers=OPERADOR, json={"texto": "x", "status_id": 2,
                                                     "aprovadores_ids": [gid]}).status_code == 422

    r = client.post(url, headers=OPERADOR, json={"texto": "Vou pedir aprovação", "status_id": st,
                                                  "aprovadores_ids": [gid]})
    assert r.status_code == 201, r.text
    d = detalhe(client, c["id"])
    assert d["status"]["nome"] == "Aguardando Aprovação"
    assert [(a["aprovador"]["id"], a["na_vez"]) for a in d["aprovacoes"]] == [(gid, True)]
    assert avisos(client, g) == ["Operador Teste pediu a sua aprovação"]
    # já há pedido em andamento: responder de novo no mesmo status não pede outra vez
    assert client.post(url, headers=OPERADOR, json={"texto": "Aguardando o gerente", "status_id": st}).status_code == 201
    decidir(client, c["id"], g)
    assert detalhe(client, c["id"])["status"]["nome"] == "Aguardando Atendimento"
