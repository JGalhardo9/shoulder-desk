"""Contratos (entrada e saída) de app/api/auth.py."""

from pydantic import BaseModel


class ConfigLogin(BaseModel):
    modo: str  # "dev" ou "okta"
    issuer: str | None = None
    client_id: str | None = None


class PerfilTeste(BaseModel):
    id: int
    nome: str
    perfil: str
