"""Tarefas agendadas (scheduler): ações automáticas por tempo sobre chamados parados.
Tudo aqui é só para administrador."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.comum import Texto, obter_ou_404, salvar
from app.api.usuario_atual import AdminAtual, admin_atual
from app.db import get_db
from app.models import Causa, Grupo, SituacaoStatus, Status, TarefaAgendada, TarefaAplicada
from app.models.base import agora_utc
from app.services import tarefas as servico

router = APIRouter(prefix="/tarefas-agendadas", tags=["Tarefas agendadas"], dependencies=[Depends(admin_atual)])
DB = Annotated[Session, Depends(get_db)]
Acao = Literal["FECHAR", "LEMBRETE"]


class Ref(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str


class TarefaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    ativo: bool
    acao: Acao
    status: Ref
    grupo: Ref | None
    dias_parado: int
    status_destino: Ref | None
    causa: Ref | None
    mensagem: str | None
    limite_por_execucao: int
    intervalo_minutos: int
    proxima_execucao_em: datetime | None
    ultima_execucao_em: datetime | None
    ultima_quantidade: int | None
    ultimo_erro: str | None
    criado_em: datetime


class TarefaCriar(BaseModel):
    nome: Texto(150)
    ativo: bool = True
    acao: Acao
    status_id: int
    grupo_id: int | None = None
    dias_parado: int = Field(ge=1, le=3650)
    status_destino_id: int | None = Field(None, description="FECHAR: status finalizado ou cancelado")
    causa_id: int | None = Field(None, description="FECHAR finalizando: causa")
    mensagem: Texto(500) | None = None
    limite_por_execucao: int = Field(50, ge=1, le=500)
    intervalo_minutos: int = Field(60, ge=1, le=60 * 24 * 7)


class TarefaAlterar(BaseModel):
    nome: Texto(150) | None = None
    ativo: bool | None = None
    acao: Acao | None = None
    status_id: int | None = None
    grupo_id: int | None = None
    dias_parado: int | None = Field(None, ge=1, le=3650)
    status_destino_id: int | None = None
    causa_id: int | None = None
    mensagem: Texto(500) | None = None
    limite_por_execucao: int | None = Field(None, ge=1, le=500)
    intervalo_minutos: int | None = Field(None, ge=1, le=60 * 24 * 7)


class ExecucaoOut(BaseModel):
    analisados: int
    tratados: int
    erros: int


def _validar(db: Session, t: TarefaAgendada) -> None:
    def erro(msg: str):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, msg)

    st = obter_ou_404(db, Status, t.status_id, "Status")
    if st.situacao in servico.ENCERRADOS:
        erro("O status dos chamados a tratar não pode ser de chamado encerrado.")
    if t.grupo_id is not None:
        obter_ou_404(db, Grupo, t.grupo_id, "Grupo")
    if t.acao == servico.FECHAR:
        if t.status_destino_id is None:
            erro("Informe o status de destino (finalizado ou cancelado).")
        destino = obter_ou_404(db, Status, t.status_destino_id, "Status de destino")
        if destino.situacao not in servico.ENCERRADOS:
            erro("O status de destino precisa ser de chamado finalizado ou cancelado.")
        if destino.situacao == SituacaoStatus.FINALIZADO:
            if t.causa_id is None:
                erro("Informe a causa para finalizar os chamados.")
            obter_ou_404(db, Causa, t.causa_id, "Causa")
        else:
            t.causa_id = None
    else:  # lembrete não muda chamado
        t.status_destino_id = t.causa_id = None


@router.get("", response_model=list[TarefaOut], summary="Tarefas agendadas")
def listar(db: DB):
    return db.scalars(select(TarefaAgendada).order_by(TarefaAgendada.nome)).all()


@router.post("", response_model=TarefaOut, status_code=status.HTTP_201_CREATED, summary="Criar tarefa")
def criar(dados: TarefaCriar, db: DB, admin: AdminAtual):
    t = TarefaAgendada(**dados.model_dump(), criado_por_id=admin.id)
    _validar(db, t)
    db.add(t)
    return salvar(db, t)


@router.get("/{id_}", response_model=TarefaOut, summary="Ver tarefa")
def ver(id_: int, db: DB):
    return obter_ou_404(db, TarefaAgendada, id_, "Tarefa")


@router.patch("/{id_}", response_model=TarefaOut, summary="Alterar tarefa")
def alterar(id_: int, dados: TarefaAlterar, db: DB):
    t = obter_ou_404(db, TarefaAgendada, id_, "Tarefa")
    for campo, valor in dados.model_dump(exclude_unset=True).items():
        if valor is None and campo in {"nome", "ativo", "acao", "status_id", "dias_parado",
                                       "limite_por_execucao", "intervalo_minutos"}:
            continue
        setattr(t, campo, valor)
    _validar(db, t)
    if {"intervalo_minutos", "ativo"} & dados.model_fields_set:
        t.proxima_execucao_em = None  # recalcula na próxima passada do job
    return salvar(db, t)


@router.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar tarefa")
def apagar(id_: int, db: DB):
    t = obter_ou_404(db, TarefaAgendada, id_, "Tarefa")
    db.execute(delete(TarefaAplicada).where(TarefaAplicada.tarefa_id == t.id))
    db.delete(t)
    salvar(db)


@router.post("/{id_}/executar", response_model=ExecucaoOut, summary="Executar agora")
def executar_agora(id_: int, db: DB):
    obter_ou_404(db, TarefaAgendada, id_, "Tarefa")
    try:
        return servico.executar(db, id_, agora_utc())
    except servico.EmExecucao:
        raise HTTPException(status.HTTP_409_CONFLICT, "Esta tarefa já está sendo executada. Tente em instantes.") from None
