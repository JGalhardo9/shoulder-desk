"""Contratos (entrada e saída) de app/api/tags.py."""

import re

from pydantic import BaseModel, ConfigDict, field_validator

from app.schemas.comum import Texto


_COR = re.compile(r"^#[0-9A-Fa-f]{6}$")


class TagOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    cor: str | None
    ativo: bool


def _cor(v: str | None) -> str | None:
    if v is not None and not _COR.match(v):
        raise ValueError("A cor deve ser no formato #RRGGBB.")
    return v.upper() if v else v


class TagCriar(BaseModel):
    nome: Texto(50)
    cor: str | None = None

    _c = field_validator("cor")(_cor)


class TagAlterar(BaseModel):
    nome: Texto(50) | None = None
    cor: str | None = None
    ativo: bool | None = None

    _c = field_validator("cor")(_cor)


class TagAdicionar(BaseModel):
    tag_id: int
