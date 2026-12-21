"""Tarefas agendadas (scheduler): ações automáticas por tempo sobre chamados parados.
Tudo aqui é só para administrador."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.comum import obter_ou_404, salvar
from app.api.usuario_atual import AdminAtual, admin_atual
from app.db import get_db
from app.models import Causa, Grupo, SituacaoStatus, Status, TarefaAgendada, TarefaAplicada
from app.models.base import agora_utc
from app.services import tarefas as servico
from app.schemas.tarefas import ExecucaoOut, TarefaAlterar, TarefaCriar, TarefaOut

router = APIRouter(prefix="/tarefas-agendadas", tags=["Tarefas agendadas"], dependencies=[Depends(admin_atual)])
DB = Annotated[Session, Depends(get_db)]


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
