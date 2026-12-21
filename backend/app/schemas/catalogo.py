"""Contratos (entrada e saída) de app/api/catalogo.py."""

from pydantic import BaseModel, Field

from app.models import TipoCampo
from app.schemas.chamados import PrioridadeRef, Ref


class CampoExtraOut(BaseModel):
    id: int
    nome: str
    tipo: TipoCampo
    opcoes: list[str]
    multipla: bool
    obrigatorio: bool
    ajuda: str | None
    mascara: str | None


class AreaRef(Ref):
    descricao: str | None
    icone: str | None


class SetorRef(Ref):
    descricao: str | None
    icone: str | None
    ordem: int


class ItemCatalogo(Ref):
    """`nome` é o assunto completo; `caminho` são as partes separadas por " - "."""

    caminho: list[str]
    descricao: str | None
    catalogos: list[Ref]
    grupo: AreaRef
    setor: SetorRef | None = Field(None, description="Setor da área (TI, Fiscal...). Sem setor: fica em 'Outros'")
    prioridade: PrioridadeRef
    impacto: int
    urgencia: int
    exige_anexo: bool
    campos_extras: list[CampoExtraOut]


class Repeticao(BaseModel):
    """Chamados do próprio usuário com o mesmo assunto (aviso antes de abrir outro)."""

    abertos: int
    finalizados_recentes: int
    dias: int
