"""Contratos (entrada e saída) de app/api/webhooks.py."""

from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, field_validator

from app.schemas.comum import Texto
from app.services import webhooks as servico


def _url_valida(url: str) -> str:
    p = urlsplit(url.strip())
    if p.scheme not in ("http", "https") or not p.hostname or p.username or p.password:
        raise ValueError("Informe uma URL http(s) sem usuário e senha.")
    try:
        servico.resolver_destino(url.strip())
    except servico.DestinoProibido as e:
        raise ValueError(str(e)) from None
    return url.strip()


def _eventos_validos(eventos: list[str]) -> list[str]:
    unicos = list(dict.fromkeys(eventos))
    desconhecidos = [e for e in unicos if e not in servico.EVENTOS]
    if desconhecidos:
        raise ValueError(f"Evento desconhecido: {', '.join(desconhecidos)}.")
    return unicos


class WebhookOut(BaseModel):
    id: int
    nome: str
    url: str
    eventos: list[str]
    ativo: bool
    criado_em: datetime


class WebhookCriado(WebhookOut):
    segredo: str = Field(description="Aparece só agora (e ao trocar o segredo): guarde.")


class WebhookCriar(BaseModel):
    nome: Texto(100)
    url: Texto(500)
    eventos: list[str] = Field(min_length=1)
    ativo: bool = True

    _u = field_validator("url")(lambda v: _url_valida(v))
    _e = field_validator("eventos")(lambda v: _eventos_validos(v))


class WebhookAlterar(BaseModel):
    nome: Texto(100) | None = None
    url: Texto(500) | None = None
    eventos: list[str] | None = Field(None, min_length=1)
    ativo: bool | None = None

    _u = field_validator("url")(lambda v: v if v is None else _url_valida(v))
    _e = field_validator("eventos")(lambda v: v if v is None else _eventos_validos(v))


class EntregaOut(BaseModel):
    id: int
    webhook_id: int
    evento: str
    situacao: Literal["PENDENTE", "ENVIADA", "FALHA"]
    tentativas: int
    proxima_tentativa_em: datetime | None
    http_status: int | None
    erro: str | None
    criado_em: datetime
    enviada_em: datetime | None
