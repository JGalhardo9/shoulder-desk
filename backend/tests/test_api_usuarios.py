"""Gerenciar acessos (usuários)."""

import pytest

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


def test_so_admin_altera(client):
    novo = {"nome": "Fulano", "email": "fulano@shoulder.com.br"}
    assert client.post("/api/usuarios", json=novo, headers=OPERADOR).status_code == 403
    assert client.patch("/api/usuarios/3", json={"nome": "X"}, headers=OPERADOR).status_code == 403
    assert client.post("/api/usuarios", json=novo, headers=LOJA).status_code == 403


def test_cria_operador_com_equipe(client):
    r = client.post("/api/usuarios", headers=ADMIN, json={
        "nome": "Nova Operadora", "email": "  Nova@Shoulder.com.br ", "perfil": "O", "grupos_ids": [1, 2]})
    assert r.status_code == 201, r.text
    u = r.json()
    assert u["email"] == "nova@shoulder.com.br" and u["grupos_ids"] == [1, 2] and u["ativo"]
    # passa a poder entrar e aparece na equipe
    assert client.get("/api/usuarios/eu", headers={"X-Usuario-Id": str(u["id"])}).json()["perfil"] == "O"
    assert u["id"] in [x["id"] for x in client.get("/api/usuarios", params={"grupo_id": 2}, headers=ADMIN).json()]


def test_solicitante_com_unidade_sem_equipe(client):
    r = client.post("/api/usuarios", headers=ADMIN, json={
        "nome": "Loja 2", "email": "loja2@shoulder.com.br", "unidade_id": 1, "grupos_ids": [1]})
    assert r.status_code == 201, r.text
    assert r.json()["perfil"] == "S" and r.json()["unidade_id"] == 1 and r.json()["grupos_ids"] == []


@pytest.mark.parametrize("dados,codigo", [
    ({"nome": "A", "email": "sem-arroba"}, 422),
    ({"nome": " ", "email": "a@b.com"}, 422),
    ({"nome": "A", "email": "a@b.com", "unidade_id": 999}, 422),
    ({"nome": "A", "email": "a@b.com", "grupos_ids": [999], "perfil": "O"}, 422),
])
def test_dados_invalidos(client, dados, codigo):
    assert client.post("/api/usuarios", json=dados, headers=ADMIN).status_code == codigo


def test_email_repetido(client):
    email = client.get("/api/usuarios/eu", headers=LOJA).json()["email"]
    r = client.post("/api/usuarios", json={"nome": "Outro", "email": email.upper()}, headers=ADMIN)
    assert r.status_code == 409


def test_desativar_tira_o_acesso(client):
    assert client.patch("/api/usuarios/3", json={"ativo": False}, headers=ADMIN).json()["ativo"] is False
    assert client.get("/api/usuarios/eu", headers=LOJA).status_code == 401
    inativos = client.get("/api/usuarios", params={"ativo": False}, headers=ADMIN).json()
    assert [u["id"] for u in inativos] == [3]


def test_muda_perfil_e_busca(client):
    r = client.patch("/api/usuarios/3", json={"perfil": "O", "grupos_ids": [1]}, headers=ADMIN)
    assert r.json()["perfil"] == "O" and r.json()["grupos_ids"] == [1]
    # volta a solicitante: sai das equipes
    assert client.patch("/api/usuarios/3", json={"perfil": "S"}, headers=ADMIN).json()["grupos_ids"] == []
    achados = client.get("/api/usuarios", params={"busca": "loja"}, headers=ADMIN).json()
    assert [u["id"] for u in achados] == [3]


def test_admin_nao_se_tranca_fora(client):
    assert client.patch("/api/usuarios/1", json={"perfil": "O"}, headers=ADMIN).status_code == 422
    assert client.patch("/api/usuarios/1", json={"ativo": False}, headers=ADMIN).status_code == 422
    # com outro admin, o primeiro pode ser rebaixado por ele
    outro = client.post("/api/usuarios", headers=ADMIN, json={"nome": "Admin 2", "email": "a2@x.com", "perfil": "A"}).json()
    r = client.patch("/api/usuarios/1", json={"perfil": "O"}, headers={"X-Usuario-Id": str(outro["id"])})
    assert r.status_code == 200
    # e agora o último admin não pode ser rebaixado
    assert client.patch(f"/api/usuarios/{outro['id']}", json={"perfil": "S"},
                        headers={"X-Usuario-Id": str(outro["id"])}).status_code == 422
