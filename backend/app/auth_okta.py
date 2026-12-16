"""Conferência do token do Okta (OIDC).

O navegador faz o login direto no Okta (Authorization Code + PKCE) e manda o
token de acesso em ``Authorization: Bearer``. Aqui a API confere a assinatura
(chaves públicas do Okta), o emissor, o público e a validade, e devolve o e-mail.
"""

from dataclasses import dataclass
from functools import lru_cache

import jwt
from jwt import PyJWKClient

from app.config import get_settings


class TokenInvalido(Exception):
    pass


@lru_cache
def _chaves(issuer: str) -> PyJWKClient:
    # as chaves ficam em cache; o Okta troca de chave de tempos em tempos e o cliente busca de novo
    return PyJWKClient(f"{issuer.rstrip('/')}/v1/keys", cache_keys=True, lifespan=3600)


@dataclass(frozen=True)
class Identidade:
    email: str
    nome: str | None  # claim "name", se o Okta mandar no token
    unidade: str | None = None  # código ou nome da unidade (claim configurável)


def identidade_do_token(token: str) -> Identidade:
    cfg = get_settings()
    try:
        chave = _chaves(cfg.okta_issuer).get_signing_key_from_jwt(token).key
        dados = jwt.decode(
            token,
            chave,
            algorithms=["RS256"],
            issuer=cfg.okta_issuer,
            audience=cfg.okta_audience,
            options={"require": ["exp", "iss", "aud"]},
            leeway=30,
        )
    except jwt.PyJWTError as e:
        raise TokenInvalido(str(e)) from e
    if cfg.okta_client_id and dados.get("cid") not in (None, cfg.okta_client_id):
        raise TokenInvalido("Token emitido para outro aplicativo.")
    email = dados.get(cfg.okta_claim_email)
    if not isinstance(email, str) or "@" not in email:
        raise TokenInvalido("O token não traz o e-mail do usuário.")
    def texto(chave: str) -> str | None:
        v = dados.get(chave) if chave else None
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            v = str(v)
        return v.strip() if isinstance(v, str) and v.strip() else None

    return Identidade(email=email.strip().lower(), nome=texto("name"), unidade=texto(cfg.okta_claim_unidade))
