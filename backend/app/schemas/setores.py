"""Contratos (entrada e saída) de app/api/setores.py."""

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.comum import Texto


# ícones que a tela sabe desenhar
ICONES = ("computador", "recibo", "pessoas", "dinheiro", "caminhao", "loja", "megafone", "predio",
          "balanca", "ferramenta", "camisa", "carrinho",
          # mais usados nas equipes
          "codigo", "dados", "rede", "wifi", "atendimento", "digital", "grafico", "escudo", "nuvem", "impressora")


Icone = Field(None, pattern=f"^({'|'.join(ICONES)})$")


class SetorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    descricao: str | None
    icone: str | None
    ordem: int
    ativo: bool
    total_areas: int = 0


class SetorCriar(BaseModel):
    nome: Texto(100)
    descricao: Texto(300) | None = None
    icone: str | None = Icone
    ordem: int = Field(0, ge=0, le=999)


class SetorAlterar(BaseModel):
    nome: Texto(100) | None = None
    descricao: Texto(300) | None = None
    icone: str | None = Icone
    ordem: int | None = Field(None, ge=0, le=999)
    ativo: bool | None = None


class GrupoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    setor_id: int | None
    setor_nome: str | None = None
    descricao: str | None
    icone: str | None
    ativo: bool


class GrupoCriar(BaseModel):
    nome: Texto(100)
    setor_id: int | None = None
    descricao: Texto(300) | None = None
    icone: str | None = Icone


class GrupoAlterar(BaseModel):
    nome: Texto(100) | None = None
    setor_id: int | None = None
    descricao: Texto(300) | None = None
    icone: str | None = Icone
    ativo: bool | None = None
