"""Formatos de entrada e saída da API de chamados."""

import enum
from datetime import UTC, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, PlainSerializer, model_validator

from app.api.comum import Texto
from app.models import DecisaoAprovacao, Nivel, Perfil, SituacaoStatus


def _utc_iso(d: datetime) -> str:
    # O banco guarda UTC sem fuso; a API devolve com "Z" para o navegador converter certo
    return d.replace(tzinfo=UTC).isoformat().replace("+00:00", "Z")


DataUTC = Annotated[datetime, PlainSerializer(_utc_iso, return_type=str)]


class _Orm(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Resumos usados dentro de outras respostas
# ---------------------------------------------------------------------------

class Ref(_Orm):
    id: int
    nome: str


class PrioridadeRef(Ref):
    cor: str | None


class StatusRef(Ref):
    situacao: SituacaoStatus
    cor: str | None = None


class UnidadeRef(_Orm):
    id: int
    codigo: str
    nome: str


class UsuarioRef(Ref):
    email: str
    perfil: Perfil


# ---------------------------------------------------------------------------
# Abrir chamado
# ---------------------------------------------------------------------------

class ChamadoCriar(BaseModel):
    auto_categoria_id: int | None = Field(None, description="Assunto do catálogo. Preenche grupo, categoria, prioridade...")
    assunto: Texto(300) | None = Field(None, description="Obrigatório se não escolher auto-categoria")
    descricao: Texto()
    solicitante_id: int | None = Field(None, description="Operador abrindo em nome de alguém. Solicitante: ignorado")
    canal_id: int | None = Field(None, description="Padrão: Portal (solicitante) ou Internamente (operador)")
    impacto: Nivel | None = None
    urgencia: Nivel | None = None
    # classificação manual (só operador; sobrepõe a auto-categoria)
    tipo_ocorrencia_id: int | None = None
    categoria_id: int | None = None
    sub_categoria_id: int | None = None
    tipo_id: int | None = None
    grupo_id: int | None = Field(None, description="Operador: qualquer assunto. Solicitante: só no assunto livre (área escolhida)")
    campos_extras: dict[int, str | list[str]] = Field(
        {}, description="Respostas aos campos extras do assunto: {id do campo: valor}. Lista múltipla: lista de opções."
    )

    @model_validator(mode="after")
    def _assunto_ou_catalogo(self):
        if self.auto_categoria_id is None and not self.assunto:
            raise ValueError("Informe o assunto ou escolha um item do catálogo (auto_categoria_id).")
        return self


# ---------------------------------------------------------------------------
# Lista
# ---------------------------------------------------------------------------

class Aba(enum.StrEnum):
    EM_ABERTO = "em_aberto"  # não finalizados/cancelados
    MEUS = "meus"  # abertos atribuídos a mim
    NA_FILA = "na_fila"  # abertos sem operador
    NAO_CATEGORIZADOS = "nao_categorizados"  # abertos sem grupo
    ENCERRADOS = "encerrados"  # finalizados ou cancelados
    TODOS = "todos"


class FiltrosLista(BaseModel):
    """Os filtros de GET /chamados (sem paginação). É o que uma visão salva guarda."""

    model_config = ConfigDict(extra="forbid")
    aba: Aba | None = None
    status_id: int | None = Field(None, gt=0)
    grupo_id: int | None = Field(None, gt=0)
    operador_id: int | None = Field(None, gt=0)
    solicitante_id: int | None = Field(None, gt=0)
    prioridade_id: int | None = Field(None, gt=0)
    tag_id: list[Annotated[int, Field(gt=0)]] | None = Field(None, max_length=20)
    busca: str | None = Field(None, max_length=200)


class SlaResumo(BaseModel):
    nome: str
    minutos: int  # prazo total, em minutos úteis
    prazo: DataUTC | None  # None enquanto pausado
    cumprido_em: DataUTC | None
    restante_minutos: int | None  # negativo = atrasado; None = chamado encerrado
    pausado: bool
    violado: bool
    situacao: str  # no_prazo | em_risco | atrasado | pausado | cumprido | violado | cancelado


class TagRef(Ref):
    cor: str | None


class ChamadoItem(_Orm):
    id: int
    codigo: str
    assunto: str
    prioridade: PrioridadeRef
    status: StatusRef
    solicitante: Ref
    unidade: UnidadeRef | None
    grupo: Ref | None
    operador: Ref | None
    criado_em: DataUTC
    atualizado_em: DataUTC
    sla_expira_em: DataUTC | None
    sla_resumo: SlaResumo | None = None  # só para operadores
    total_interacoes: int = 0
    total_anexos: int = 0
    tags: list[TagRef] = []  # só para operadores


class Pagina(BaseModel):
    itens: list[ChamadoItem]
    total: int
    pagina: int
    tamanho: int


class Contadores(BaseModel):
    em_aberto: int
    meus: int
    na_fila: int
    nao_categorizados: int
    por_status: dict[str, int]


# ---------------------------------------------------------------------------
# Detalhe
# ---------------------------------------------------------------------------

class AnexoOut(_Orm):
    id: int
    nome_arquivo: str
    content_type: str
    tamanho_bytes: int
    interacao_id: int | None
    enviado_por: Ref
    criado_em: DataUTC


class InteracaoOut(_Orm):
    id: int
    autor: Ref
    texto: str | None
    publica: bool
    status_anterior: StatusRef | None
    status: StatusRef | None
    transferido_grupo: Ref | None
    transferido_operador: Ref | None
    causa_id: int | None
    minutos_gastos: int | None
    protocolo_terceiro: str | None
    criado_em: DataUTC


class ComentarioOut(_Orm):
    id: int
    autor: Ref
    texto: str
    mencionados: list[Ref]
    criado_em: DataUTC


class LogOut(_Orm):
    id: int
    usuario: Ref | None
    acao: str
    detalhe: str | None
    criado_em: DataUTC


class CampoExtraValor(BaseModel):
    id: int
    nome: str
    valor: str  # lista múltipla: uma opção por linha


class ChamadoDetalhe(ChamadoItem):
    descricao: str
    canal: Ref
    aberto_por: Ref
    auto_categoria_id: int | None
    tipo_ocorrencia: Ref | None
    categoria: Ref | None
    sub_categoria: Ref | None
    tipo: Ref | None
    impacto: Nivel
    urgencia: Nivel
    causa: Ref | None
    terceiro: Ref | None
    chamado_pai_id: int | None
    resolvido_primeiro_contato: bool
    agendamento_inicio: DataUTC | None
    agendamento_fim: DataUTC | None
    primeiro_atendimento_em: DataUTC | None
    resolvido_em: DataUTC | None
    cancelado_em: DataUTC | None
    interacoes: list[InteracaoOut]
    anexos: list[AnexoOut]
    campos_extras: list[CampoExtraValor] = []
    aprovacoes: list["AprovacaoOut"] = []
    # só para operadores (vazio para o solicitante)
    comentarios: list[ComentarioOut] = []
    logs: list[LogOut] = []


# ---------------------------------------------------------------------------
# Ações
# ---------------------------------------------------------------------------

class InteracaoCriar(BaseModel):
    texto: Texto() | None = None
    publica: bool = Field(True, description="False = comentário interno (só operadores veem)")
    status_id: int | None = Field(None, description="Novo status")
    causa_id: int | None = Field(None, description="Obrigatória ao finalizar")
    transferir_grupo_id: int | None = None
    transferir_operador_id: int | None = None
    forma_atendimento_id: int | None = None
    minutos_gastos: int | None = Field(None, ge=0, le=24 * 60)
    terceiro_id: int | None = None
    protocolo_terceiro: Texto(100) | None = None
    frase_pronta_id: int | None = None
    agendamento_inicio: datetime | None = None
    agendamento_fim: datetime | None = None
    aprovadores_ids: list[int] | None = Field(
        None, max_length=10, description="Obrigatório ao mudar para 'Aguardando Aprovação': quem aprova")
    aprovacao_sequencial: bool = Field(False, description="Um de cada vez, na ordem de aprovadores_ids")

    @model_validator(mode="after")
    def _agenda(self):
        if self.agendamento_fim and self.agendamento_inicio and self.agendamento_fim < self.agendamento_inicio:
            raise ValueError("O fim do agendamento é anterior ao início.")
        return self


class ChamadoAlterar(BaseModel):
    """Classificação feita pelo operador. Campos omitidos não mudam."""

    assunto: Texto(300) | None = None
    tipo_ocorrencia_id: int | None = None
    categoria_id: int | None = None
    sub_categoria_id: int | None = None
    tipo_id: int | None = None
    impacto: Nivel | None = None
    urgencia: Nivel | None = None


class ComentarioCriar(BaseModel):
    texto: Texto()
    mencionar_ids: list[int] = []


# ---------------------------------------------------------------------------
# Agenda
# ---------------------------------------------------------------------------

class AgendamentoCriar(BaseModel):
    inicio: datetime
    fim: datetime | None = None
    avisar_solicitante: bool = Field(True, description="Registra uma resposta pública com a data")
    mudar_status: bool = Field(True, description="Muda o status para Agendamento (pausa o SLA)")
    observacao: Texto(500) | None = None

    @model_validator(mode="after")
    def _ordem(self):
        if self.fim and self.fim <= self.inicio:
            raise ValueError("O fim precisa ser depois do início.")
        return self


class Desagendar(BaseModel):
    avisar_solicitante: bool = True
    motivo: Texto(500) | None = None


class AgendaItem(ChamadoItem):
    agendamento_inicio: DataUTC
    agendamento_fim: DataUTC | None


# ---------------------------------------------------------------------------
# Aprovações
# ---------------------------------------------------------------------------

class AprovacaoOut(_Orm):
    id: int
    aprovador: Ref
    ordem: int
    decisao: DecisaoAprovacao | None  # None = pendente
    justificativa: str | None
    criado_em: DataUTC
    decidido_em: DataUTC | None
    na_vez: bool = False  # pendente e já pode decidir (em sequência, só a menor ordem)


class AprovacaoPedir(BaseModel):
    aprovadores_ids: list[int] = Field(min_length=1, max_length=10)
    sequencial: bool = Field(False, description="Um de cada vez, na ordem da lista (senão, todos ao mesmo tempo)")
    mensagem: Texto(500) | None = None


class AprovacaoDecidir(BaseModel):
    aprovado: bool
    justificativa: Texto(1000) | None = Field(None, description="Obrigatória para reprovar")


class AprovacaoCancelar(BaseModel):
    motivo: Texto(500) | None = None


class MinhaAprovacao(BaseModel):
    chamado: ChamadoItem
    aprovacao: AprovacaoOut
    pedido_por: str | None = None


class MinhasAprovacoes(BaseModel):
    itens: list[MinhaAprovacao]
    pendentes: int


ChamadoDetalhe.model_rebuild()
