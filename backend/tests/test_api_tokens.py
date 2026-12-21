"""Tokens de API pessoais: escopos, limite do perfil, expiração, revogação, só o hash no banco."""

import hashlib
from datetime import timedelta

from sqlalchemy.orm import Session

from app.models import ApiToken, Usuario
from app.models.base import agora_utc

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


def criar(client, headers=OPERADOR, escopos=("chamados:ler",), **extra):
    r = client.post("/api/tokens", json={"nome": "integração", "escopos": list(escopos)} | extra, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def com(token):
    return {"Authorization": f"Bearer {token['token']}"}


def test_token_aparece_so_na_criacao_e_so_o_hash_fica(client, engine):
    t = criar(client)
    assert t["token"].startswith("sdk_") and t["prefixo"] == t["token"][:8]
    lista = client.get("/api/tokens", headers=OPERADOR).json()
    assert len(lista) == 1 and "token" not in lista[0] and "token_hash" not in lista[0]
    with Session(engine) as db:
        reg = db.get(ApiToken, t["id"])
        assert reg.token_hash == hashlib.sha256(t["token"].encode()).hexdigest()
        assert t["token"] not in (reg.token_hash, reg.prefixo, reg.escopos)


def test_token_age_como_o_dono_dentro_dos_escopos(client):
    t = criar(client)
    r = client.get("/api/chamados", headers=com(t))
    assert r.status_code == 200, r.text
    # sem escopo de escrita
    r = client.post("/api/chamados", json={"auto_categoria_id": 2, "descricao": "x"}, headers=com(t))
    assert r.status_code == 403 and "chamados:escrever" in r.json()["detail"]
    # outra área
    assert client.get("/api/notificacoes", headers=com(t)).status_code == 403
    assert client.get("/api/indicadores", headers=com(t)).status_code == 403


def test_escrever_inclui_ler(client):
    t = criar(client, headers=LOJA, escopos=["chamados:escrever"])
    assert client.get("/api/chamados", headers=com(t)).status_code == 200
    r = client.post("/api/chamados", json={"auto_categoria_id": 2, "descricao": "Pelo token"}, headers=com(t))
    assert r.status_code == 201, r.text


def test_token_do_solicitante_continua_so_vendo_os_proprios(client):
    client.post("/api/chamados", json={"auto_categoria_id": 2, "descricao": "meu"}, headers=LOJA)
    client.post("/api/chamados", json={"auto_categoria_id": 2, "descricao": "do operador"}, headers=OPERADOR)
    t = criar(client, headers=LOJA)
    com_token = client.get("/api/chamados", headers=com(t)).json()
    sem_token = client.get("/api/chamados", headers=LOJA).json()
    assert com_token == sem_token


def test_nunca_mais_que_o_criador(client):
    def pedir(h, esc):
        return client.post("/api/tokens", json={"nome": "x", "escopos": [esc]}, headers=h).status_code

    assert pedir(LOJA, "indicadores:ler") == 403
    assert pedir(LOJA, "cadastros:escrever") == 403
    assert pedir(OPERADOR, "cadastros:escrever") == 403
    assert pedir(OPERADOR, "indicadores:ler") == 201
    assert pedir(ADMIN, "cadastros:escrever") == 201
    assert pedir(ADMIN, "usuarios:escrever") == 422  # escopo que não existe
    assert client.post("/api/tokens", json={"nome": "x", "escopos": []}, headers=ADMIN).status_code == 422
    assert client.get("/api/tokens/escopos", headers=LOJA).json() == [
        "chamados:ler", "chamados:escrever", "notificacoes:ler", "notificacoes:escrever", "cadastros:ler"]


def test_se_o_dono_perde_o_perfil_o_token_perde_junto(client, engine):
    t = criar(client, headers=OPERADOR, escopos=["indicadores:ler"])
    assert client.get("/api/indicadores", headers=com(t)).status_code == 200
    with Session(engine) as db:
        db.get(Usuario, 2).perfil = "S"
        db.commit()
    assert client.get("/api/indicadores", headers=com(t)).status_code == 403


def test_token_nao_chega_em_rotas_sensiveis(client):
    t = criar(client, headers=ADMIN, escopos=["chamados:escrever", "cadastros:escrever"])
    h = com(t)
    assert client.get("/api/tokens", headers=h).status_code == 403  # token não cria token
    assert client.post("/api/tokens", json={"nome": "x", "escopos": ["chamados:ler"]}, headers=h).status_code == 403
    assert client.get("/api/usuarios", headers=h).status_code == 403
    assert client.get("/api/webhooks", headers=h).status_code == 403
    assert client.get("/api/tarefas-agendadas", headers=h).status_code == 403


def test_expirado_revogado_e_inativo(client, engine):
    t = criar(client, dias_validade=1)
    assert client.get("/api/chamados", headers=com(t)).status_code == 200
    with Session(engine) as db:
        db.get(ApiToken, t["id"]).expira_em = agora_utc() - timedelta(seconds=1)
        db.commit()
    assert client.get("/api/chamados", headers=com(t)).status_code == 401

    t2 = criar(client)
    assert client.delete(f"/api/tokens/{t2['id']}", headers=OPERADOR).status_code == 204
    assert client.get("/api/chamados", headers=com(t2)).status_code == 401

    t3 = criar(client)
    with Session(engine) as db:
        db.get(Usuario, 2).ativo = False
        db.commit()
    assert client.get("/api/chamados", headers=com(t3)).status_code == 401


def test_token_invalido_e_registro_de_uso(client, engine):
    assert client.get("/api/chamados", headers={"Authorization": "Bearer sdk_nao-existe"}).status_code == 401
    t = criar(client)
    client.get("/api/chamados", headers=com(t))
    with Session(engine) as db:
        assert db.get(ApiToken, t["id"]).ultimo_uso_em is not None


def test_so_o_dono_revoga_e_ve(client):
    t = criar(client, headers=OPERADOR)
    assert client.delete(f"/api/tokens/{t['id']}", headers=LOJA).status_code == 404
    assert client.get("/api/tokens", headers=LOJA).json() == []


def test_token_nao_aciona_a_ia(client, monkeypatch):
    from app.services import ia_sugestao

    def proibido(*a, **k):
        raise AssertionError("a IA não pode ser chamada por token de API")

    monkeypatch.setattr(ia_sugestao, "gerar_sugestao", proibido)
    t = criar(client, headers=OPERADOR, escopos=("chamados:escrever",))
    # criar e alterar chamado pelo token não dispara a IA
    r = client.post("/api/chamados", json={"auto_categoria_id": 2, "descricao": "via token"}, headers=com(t))
    assert r.status_code == 201, r.text
    cid = r.json()["id"]
    assert client.post(f"/api/chamados/{cid}/comentarios", json={"texto": "oi"}, headers=com(t)).status_code in (200, 201)
    # e o pedido explícito de sugestão é recusado para token (a mesma pessoa, logada, consegue pedir)
    assert client.post(f"/api/chamados/{cid}/sugestao-ia", headers=com(t)).status_code == 403
    assert client.get(f"/api/chamados/{cid}/sugestao-ia", headers=com(t)).status_code == 403
    assert client.get(f"/api/chamados/{cid}/sugestao-ia", headers=OPERADOR).status_code == 200
