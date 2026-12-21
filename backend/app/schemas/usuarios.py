"""Contratos (entrada e saída) de app/api/usuarios.py."""

import re

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models import Perfil


EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class UsuarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    email: str
    perfil: Perfil
    unidade_id: int | None
    grupos_ids: list[int]
    ativo: bool


class UsuarioSalvar(BaseModel):
    nome: str | None = Field(None, min_length=1, max_length=150)
    email: str | None = Field(None, max_length=200)
    perfil: Perfil | None = None
    unidade_id: int | None = None
    grupos_ids: list[int] | None = None
    ativo: bool | None = None

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str | None) -> str | None:
        if v is not None and not v.strip():
            raise ValueError("Informe o nome.")
        return v.strip() if v else v

    @field_validator("email")
    @classmethod
    def _email(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip().lower()
        if not EMAIL.match(v):
            raise ValueError("E-mail inválido.")
        return v


class UsuarioCriar(UsuarioSalvar):
    nome: str = Field(min_length=1, max_length=150)
    email: str = Field(max_length=200)
    perfil: Perfil = Perfil.SOLICITANTE
