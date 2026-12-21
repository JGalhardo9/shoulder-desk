"""Contratos (entrada e saída) de app/api/tokens.py."""

from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.comum import Texto


class TokenOut(BaseModel):
    id: int
    nome: str
    prefixo: str
    escopos: list[str]
    expira_em: datetime | None
    ultimo_uso_em: datetime | None
    revogado_em: datetime | None
    criado_em: datetime


class TokenCriado(TokenOut):
    token: str = Field(description="Aparece só agora: guarde. O banco guarda apenas o hash.")


class TokenCriar(BaseModel):
    nome: Texto(100)
    escopos: list[str] = Field(min_length=1, max_length=10)
    dias_validade: int | None = Field(None, ge=1, le=3650, description="Sem valor = não expira")
