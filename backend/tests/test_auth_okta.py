"""Login pelo Okta: a API confere o token e acha o usuário pelo e-mail."""

import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app import auth_okta
from app.config import get_settings

ISSUER = "https://exemplo.okta.com/oauth2/default"
CHAVE = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OUTRA_CHAVE = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class _ChavePublica:
    key = CHAVE.public_key()


class _Jwks:
    def get_signing_key_from_jwt(self, _token):
        return _ChavePublica()


@pytest.fixture
def okta(monkeypatch):
    cfg = get_settings()
    for k, v in {"auth_modo": "okta", "okta_issuer": ISSUER, "okta_client_id": "app1",
                 "okta_audience": "api://default", "okta_claim_email": "sub"}.items():
        monkeypatch.setattr(cfg, k, v)
    monkeypatch.setattr(auth_okta, "_chaves", lambda _issuer: _Jwks())


def token(email="admin@exemplo.com", chave=CHAVE, **extra):
    agora = int(time.time())
    dados = {"sub": email, "iss": ISSUER, "aud": "api://default", "cid": "app1", "iat": agora, "exp": agora + 600}
    dados.update(extra)
    return {"Authorization": "Bearer " + jwt.encode(dados, chave, algorithm="RS256")}


def test_config_publica(client, okta):
    assert client.get("/api/auth/config").json() == {"modo": "okta", "issuer": ISSUER, "client_id": "app1"}


def test_config_dev(client):
    assert client.get("/api/auth/config").json()["modo"] == "dev"


def test_entra_pelo_email(client, okta):
    r = client.get("/api/usuarios/eu", headers=token("ADMIN@exemplo.com"))
    assert r.status_code == 200, r.text
    assert r.json()["perfil"] == "A"


def test_cabecalho_de_teste_nao_vale_no_okta(client, okta):
    assert client.get("/api/usuarios/eu", headers={"X-Usuario-Id": "1"}).status_code == 401


@pytest.mark.parametrize("cab", [
    token(chave=OUTRA_CHAVE),  # assinatura falsa
    token(exp=int(time.time()) - 3600),  # vencido
    token(iss="https://outro.okta.com/oauth2/default"),
    token(aud="api://outra"),
    token(cid="outro-app"),
    {"Authorization": "Bearer abc"},
    {"Authorization": "Basic xyz"},
])
def test_token_invalido(client, okta, cab):
    assert client.get("/api/usuarios/eu", headers=cab).status_code == 401


def test_primeira_entrada_vira_solicitante(client, okta):
    r = client.get("/api/usuarios/eu", headers=token("maria.da-silva@exemplo.com"))
    assert r.status_code == 200, r.text
    u = r.json()
    assert u["perfil"] == "S" and u["nome"] == "Maria Da Silva" and u["grupos_ids"] == [] and u["ativo"]
    # segunda entrada: mesmo usuário, sem duplicar
    assert client.get("/api/usuarios/eu", headers=token("Maria.Da-Silva@exemplo.com")).json()["id"] == u["id"]
    # já pode abrir chamado
    assert client.post("/api/chamados", json={"assunto": "Teste", "descricao": "x"},
                       headers=token("maria.da-silva@exemplo.com")).status_code == 201


def test_usa_o_nome_do_token(client, okta):
    assert client.get("/api/usuarios/eu", headers=token("jg@exemplo.com", name="Juliano G.")).json()["nome"] == "Juliano G."


def test_admin_ajusta_depois(client, okta):
    u = client.get("/api/usuarios/eu", headers=token("novo@exemplo.com")).json()
    client.patch(f"/api/usuarios/{u['id']}", json={"perfil": "O", "grupos_ids": [1]}, headers=token())
    assert client.get("/api/usuarios/eu", headers=token("novo@exemplo.com")).json()["perfil"] == "O"


def test_sem_cadastro_automatico(client, okta, monkeypatch):
    monkeypatch.setattr(get_settings(), "okta_cadastro_automatico", False)
    r = client.get("/api/usuarios/eu", headers=token("ninguem@exemplo.com"))
    assert r.status_code == 403 and "ainda não tem acesso" in r.json()["detail"]


def test_dominio_nao_permitido(client, okta, monkeypatch):
    monkeypatch.setattr(get_settings(), "okta_dominios", ["shoulder.com.br"])
    assert client.get("/api/usuarios/eu", headers=token("alguem@gmail.com")).status_code == 403
    assert client.get("/api/usuarios/eu", headers=token("alguem@shoulder.com.br")).status_code == 200


def test_bloqueado(client, okta):
    client.patch("/api/usuarios/3", json={"ativo": False}, headers=token())
    r = client.get("/api/usuarios/eu", headers=token("loja01@exemplo.com"))
    assert r.status_code == 403 and "bloqueado" in r.json()["detail"]


def test_unidade_vem_do_login(client, okta):
    unidades = client.get("/api/unidades", headers=token()).json()
    loja = next(u for u in unidades if u["codigo"].isdigit())
    # pelo código sem zeros à esquerda
    u = client.get("/api/usuarios/eu", headers=token("vendedor@exemplo.com", unidade=str(int(loja["codigo"])))).json()
    assert u["unidade_id"] == loja["id"]
    # pelo nome; e o chamado leva a unidade
    outra = next(x for x in unidades if x["id"] != loja["id"])
    u = client.get("/api/usuarios/eu", headers=token("vendedor@exemplo.com", unidade=outra["nome"].upper())).json()
    assert u["unidade_id"] == outra["id"]
    c = client.post("/api/chamados", json={"assunto": "X", "descricao": "y"}, headers=token("vendedor@exemplo.com")).json()
    assert c["unidade"]["id"] == outra["id"]
    # unidade desconhecida ou ausente: mantém a atual
    assert client.get("/api/usuarios/eu", headers=token("vendedor@exemplo.com", unidade="999")).json()["unidade_id"] == outra["id"]
