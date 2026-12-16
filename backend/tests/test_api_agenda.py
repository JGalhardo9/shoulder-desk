"""Agendar atendimento e a tela Agenda."""

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}  # equipe Sistemas
LOJA = {"X-Usuario-Id": "3"}

# 18/12/2026 (sex) 14:00–15:30 em Brasília = 17:00–18:30 UTC
INICIO = "2026-12-18T14:00:00-03:00"
FIM = "2026-12-18T15:30:00-03:00"
SEMANA = {"de": "2026-12-14T00:00:00-03:00", "ate": "2026-12-21T00:00:00-03:00"}


def _grupo(client, nome):
    return next(g["id"] for g in client.get("/api/grupos", headers=ADMIN).json() if g["nome"] == nome)


def abrir(client):
    r = client.post("/api/chamados", headers=LOJA, json={
        "assunto": "Visita técnica", "descricao": "Trocar teclado", "grupo_id": _grupo(client, "Sistemas")})
    assert r.status_code == 201, r.text
    return r.json()


def agendar(client, id_, headers=OPERADOR, esperado=200, **dados):
    r = client.put(f"/api/chamados/{id_}/agendamento", json={"inicio": INICIO, "fim": FIM} | dados, headers=headers)
    assert r.status_code == esperado, r.text
    return r.json()


def detalhe(client, id_, headers=OPERADOR):
    return client.get(f"/api/chamados/{id_}", headers=headers).json()


def test_agendar_registra_na_conversa_e_pausa(client):
    c = abrir(client)
    i = agendar(client, c["id"])
    assert i["texto"] == "Atendimento agendado para sex, 18/12 das 14:00 às 15:30."
    assert i["publica"] and i["status"]["nome"] == "Agendamento"
    d = detalhe(client, c["id"])
    assert d["agendamento_inicio"] == "2026-12-18T17:00:00Z" and d["agendamento_fim"] == "2026-12-18T18:30:00Z"
    assert d["sla_resumo"]["pausado"]
    # o solicitante vê a data na conversa
    assert any("18/12" in (x["texto"] or "") for x in detalhe(client, c["id"], LOJA)["interacoes"])


def test_remarcar_sem_mudar_status_e_sem_avisar(client):
    c = abrir(client)
    agendar(client, c["id"])
    i = agendar(client, c["id"], inicio="2026-12-19T09:00:00-03:00", fim=None, mudar_status=False,
                avisar_solicitante=False, observacao="Levar teclado novo")
    assert i["texto"] == "Atendimento remarcado para sáb, 19/12 às 09:00.\nLevar teclado novo"
    assert not i["publica"]


def test_validacoes(client):
    c = abrir(client)
    agendar(client, c["id"], headers=LOJA, esperado=403)
    agendar(client, c["id"], esperado=422, fim="2026-12-18T13:00:00-03:00")  # fim antes do início
    r = client.post(f"/api/chamados/{c['id']}/agendamento/desmarcar", json={}, headers=OPERADOR)
    assert r.status_code == 422  # não tem agendamento


def test_desmarcar(client):
    c = abrir(client)
    agendar(client, c["id"])
    r = client.post(f"/api/chamados/{c['id']}/agendamento/desmarcar", json={"motivo": "Loja fechada"},
                    headers=OPERADOR)
    assert r.status_code == 200, r.text
    assert r.json()["texto"] == "Agendamento de sex, 18/12 das 14:00 às 15:30 desmarcado.\nLoja fechada"
    d = detalhe(client, c["id"])
    assert d["agendamento_inicio"] is None
    assert "AGENDAMENTO_CANCELADO" in [l["acao"] for l in d["logs"]]


def test_agenda_por_periodo_e_escopo(client):
    c1, c2 = abrir(client), abrir(client)
    agendar(client, c1["id"])
    agendar(client, c2["id"], inicio="2026-12-28T10:00:00-03:00", fim=None)  # outra semana

    r = client.get("/api/agenda", params=SEMANA, headers=OPERADOR)
    assert r.status_code == 200, r.text
    assert [i["id"] for i in r.json()] == [c1["id"]]
    assert r.json()[0]["agendamento_inicio"] == "2026-12-18T17:00:00Z"

    # o admin não é da equipe Sistemas nem o responsável: só vê em "todos"
    assert client.get("/api/agenda", params=SEMANA | {"escopo": "equipe"}, headers=ADMIN).json() == []
    assert len(client.get("/api/agenda", params=SEMANA | {"escopo": "todos"}, headers=ADMIN).json()) == 1
    assert client.get("/api/agenda", params=SEMANA | {"escopo": "meus"}, headers=OPERADOR).json() == []
    assert client.get("/api/agenda", params=SEMANA, headers=LOJA).status_code == 403
