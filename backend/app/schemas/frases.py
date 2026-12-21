"""Contratos (entrada e saída) de app/api/frases.py."""

from pydantic import BaseModel, ConfigDict

from app.schemas.comum import Texto


class FraseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    texto: str
    auto_categoria_id: int | None
    ativo: bool


class FraseCriar(BaseModel):
    nome: Texto(150)
    texto: Texto()
    auto_categoria_id: int | None = None


class FraseAlterar(BaseModel):
    nome: Texto(150) | None = None
    texto: Texto() | None = None
    auto_categoria_id: int | None = None
    ativo: bool | None = None
