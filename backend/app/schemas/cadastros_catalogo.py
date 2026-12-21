"""Contratos (entrada e saída) de app/api/cadastros_catalogo.py."""

from decimal import Decimal

from pydantic import BaseModel, Field, field_validator

from app.models import Nivel, TipoCampo
from app.schemas.comum import Texto


class CampoExtraOut(BaseModel):
    id: int
    nome: str
    tipo: TipoCampo
    opcoes: list[str]
    multipla: bool
    obrigatorio: bool
    ajuda: str | None
    mascara: str | None
    ativo: bool
    total_assuntos: int  # em quantas auto-categorias está


class CampoExtraSalvar(BaseModel):
    nome: Texto(150) | None = None
    tipo: TipoCampo | None = None
    opcoes: list[str] | None = None
    multipla: bool | None = None
    obrigatorio: bool | None = None
    ajuda: Texto(300) | None = None
    mascara: Texto(50) | None = None
    ativo: bool | None = None

    @field_validator("opcoes")
    @classmethod
    def _limpar(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return v
        vistas, saida = set(), []
        for o in (x.strip() for x in v):
            if o and o.lower() not in vistas:
                vistas.add(o.lower())
                saida.append(o)
        return saida


class CampoExtraCriar(CampoExtraSalvar):
    nome: Texto(150)
    tipo: TipoCampo = TipoCampo.TEXTO


class RefNome(BaseModel):
    id: int
    nome: str


class AutoCategoriaOut(BaseModel):
    id: int
    assunto: str
    grupo: RefNome
    tipo_ocorrencia: RefNome
    categoria: RefNome
    sub_categoria: RefNome | None
    tipo: RefNome | None
    impacto: int
    urgencia: int
    exige_aprovacao: bool
    permite_fcr: bool
    exige_anexo: bool
    valor_padrao_hora: Decimal | None
    descricao: str | None
    campos_extras_ids: list[int]  # na ordem em que aparecem ao abrir o chamado
    aprovadores: list[RefNome] = []  # na ordem; pedidos ao abrir se exige_aprovacao
    aprovacao_sequencial: bool = False
    ativo: bool


class AutoCategoriaSalvar(BaseModel):
    assunto: Texto(300) | None = None
    grupo_id: int | None = None
    tipo_ocorrencia_id: int | None = None
    categoria_id: int | None = None
    sub_categoria_id: int | None = None
    tipo_id: int | None = None
    impacto: Nivel | None = None
    urgencia: Nivel | None = None
    exige_aprovacao: bool | None = None
    permite_fcr: bool | None = None
    exige_anexo: bool | None = None
    valor_padrao_hora: Decimal | None = Field(None, ge=0, max_digits=10, decimal_places=2)
    descricao: str | None = None
    campos_extras_ids: list[int] | None = None
    aprovadores_ids: list[int] | None = Field(None, max_length=10)
    aprovacao_sequencial: bool | None = None
    ativo: bool | None = None


class AutoCategoriaCriar(AutoCategoriaSalvar):
    assunto: Texto(300)
    grupo_id: int
    tipo_ocorrencia_id: int
    categoria_id: int
    impacto: Nivel = Nivel.BAIXA
    urgencia: Nivel = Nivel.BAIXA
