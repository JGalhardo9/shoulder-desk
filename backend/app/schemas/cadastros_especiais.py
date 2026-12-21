"""Contratos (entrada e saída) de app/api/cadastros_especiais.py."""

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models import Nivel, SituacaoStatus
from app.schemas.comum import Texto


Cor = str | None  # validada pelo padrão abaixo


PADRAO_COR = r"^#[0-9A-Fa-f]{6}$"


class SubCategoriaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    categoria_id: int
    categoria_nome: str
    nome: str
    ativo: bool


class SubCategoriaCriar(BaseModel):
    categoria_id: int
    nome: Texto(100)


class SubCategoriaAlterar(BaseModel):
    categoria_id: int | None = None
    nome: Texto(100) | None = None
    ativo: bool | None = None


class StatusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    situacao: SituacaoStatus
    inicial: bool
    pausa_sla: bool
    encerra: bool
    frase_padrao: str | None
    icone: str | None
    cor: str | None
    ordem: int
    ativo: bool


class StatusCriar(BaseModel):
    nome: Texto(50)
    situacao: SituacaoStatus = Field(description="A = aberto (SLA corre), P = pausado, F = finalizado, C = cancelado")
    inicial: bool = False
    frase_padrao: Texto(500) | None = None
    icone: Texto(50) | None = None
    cor: Cor = Field(None, pattern=PADRAO_COR)
    ordem: int = 0


class StatusAlterar(BaseModel):
    nome: Texto(50) | None = None
    situacao: SituacaoStatus | None = None
    inicial: bool | None = None
    frase_padrao: Texto(500) | None = None
    icone: Texto(50) | None = None
    cor: Cor = Field(None, pattern=PADRAO_COR)
    ordem: int | None = None
    ativo: bool | None = None


class UnidadeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    codigo: str
    nome: str
    marca: str | None
    email: str | None
    ativo: bool


class UnidadeCriar(BaseModel):
    codigo: Texto(20)
    nome: Texto(150)
    marca: Texto(50) | None = None
    email: EmailStr | None = Field(None, max_length=200)


class UnidadeAlterar(BaseModel):
    codigo: Texto(20) | None = None
    nome: Texto(150) | None = None
    marca: Texto(50) | None = None
    email: EmailStr | None = Field(None, max_length=200)
    ativo: bool | None = None


class PrioridadeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    cor: str | None


class MatrizOut(BaseModel):
    impacto: Nivel
    urgencia: Nivel
    prioridade: PrioridadeOut
