"""Frases prontas individuais: cada operador só vê e usa as suas."""

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


def criar(client, headers=OPERADOR, **dados):
    corpo = {"nome": "Caixa reiniciado", "texto": "Reiniciamos o caixa.", **dados}
    return client.post("/api/frases-prontas", json=corpo, headers=headers)


def nomes(client, headers=OPERADOR, **params):
    return {f["nome"] for f in client.get("/api/frases-prontas", params=params, headers=headers).json()}


def test_cada_operador_ve_so_as_suas(client):
    assert criar(client).status_code == 201
    assert criar(client, ADMIN, nome="Do admin").status_code == 201  # admin também tem as dele
    assert nomes(client) == {"Caixa reiniciado", "Aguardando resposta do solicitante"}
    assert nomes(client, ADMIN) == {"Do admin"}


def test_do_assunto_mais_as_gerais(client):
    criar(client, auto_categoria_id=2)
    assert nomes(client, auto_categoria_id=2) == {"Caixa reiniciado", "Aguardando resposta do solicitante"}
    assert nomes(client, auto_categoria_id=1) == {"Aguardando resposta do solicitante"}


def test_nao_altera_frase_de_outro(client):
    f = criar(client).json()
    assert client.patch(f"/api/frases-prontas/{f['id']}", json={"nome": "X"}, headers=ADMIN).status_code == 404
    assert client.get(f"/api/frases-prontas/{f['id']}", headers=ADMIN).status_code == 404
    r = client.patch(f"/api/frases-prontas/{f['id']}", json={"nome": "Novo nome", "ativo": False}, headers=OPERADOR)
    assert r.status_code == 200 and r.json()["nome"] == "Novo nome" and not r.json()["ativo"]


def test_operador_comum_pode_criar(client):
    # não é cadastro de admin: qualquer operador cria as suas
    assert criar(client, OPERADOR).status_code == 201
    assert criar(client, LOJA).status_code == 403
    assert client.get("/api/frases-prontas", headers=LOJA).status_code == 403


def test_assunto_inexistente(client):
    assert criar(client, auto_categoria_id=999).status_code == 404


def test_nao_usa_frase_de_outro_na_resposta(client):
    c = client.post("/api/chamados", json={"assunto": "A", "descricao": "b"}, headers=LOJA).json()
    f = criar(client).json()
    r = client.post(f"/api/chamados/{c['id']}/interacoes", json={"frase_pronta_id": f["id"]}, headers=ADMIN)
    assert r.status_code == 422
    r = client.post(f"/api/chamados/{c['id']}/interacoes", json={"frase_pronta_id": f["id"], "status_id": 2}, headers=OPERADOR)
    assert r.status_code == 201 and r.json()["texto"] == "Reiniciamos o caixa."


def test_apagar_frase(client):
    c = client.post("/api/chamados", json={"assunto": "A", "descricao": "b"}, headers=LOJA).json()
    f = criar(client).json()
    r = client.post(f"/api/chamados/{c['id']}/interacoes", json={"frase_pronta_id": f["id"], "status_id": 2}, headers=OPERADOR)
    assert r.status_code == 201
    assert client.delete(f"/api/frases-prontas/{f['id']}", headers=ADMIN).status_code == 404  # não é dele
    assert client.delete(f"/api/frases-prontas/{f['id']}", headers=OPERADOR).status_code == 204
    assert "Caixa reiniciado" not in nomes(client)
    # a resposta que usou a frase continua com o texto
    detalhe = client.get(f"/api/chamados/{c['id']}", headers=OPERADOR).json()
    assert detalhe["interacoes"][0]["texto"] == "Reiniciamos o caixa."
