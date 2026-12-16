"""O sino no topo: avisos da pessoa logada (cada um só vê os seus)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.api.usuario_atual import UsuarioAtual
from app.db import get_db
from app.models import Notificacao
from app.schemas.chamados import DataUTC
from app.services import notificacoes as servico

router = APIRouter(prefix="/notificacoes", tags=["Notificações"])
DB = Annotated[Session, Depends(get_db)]


class NotificacaoOut(BaseModel):
    id: int
    tipo: str
    texto: str
    chamado_id: int
    chamado_codigo: str
    chamado_assunto: str
    autor_nome: str | None
    criado_em: DataUTC
    lida: bool


class Notificacoes(BaseModel):
    itens: list[NotificacaoOut]
    nao_lidas: int
    nao_vistas: int  # chegaram depois da última vez que a pessoa abriu o sino (a bolinha)


class MarcarLidas(BaseModel):
    ids: list[int] | None = None  # None = todas
    chamado_id: int | None = None  # só as deste chamado (ao abrir o chamado)


@router.get("", response_model=Notificacoes, summary="Meus avisos, mais novos primeiro")
def listar(db: DB, usuario: UsuarioAtual, limite: Annotated[int, Query(ge=1, le=100)] = 30,
           so_nao_lidas: bool = False):
    consulta = (select(Notificacao).options(joinedload(Notificacao.chamado), joinedload(Notificacao.autor))
                .where(Notificacao.usuario_id == usuario.id))
    if so_nao_lidas:
        consulta = consulta.where(Notificacao.lida_em.is_(None))
    itens = db.scalars(consulta.order_by(Notificacao.criado_em.desc(), Notificacao.id.desc()).limit(limite)).all()
    nao_lidas = db.scalar(select(func.count()).select_from(Notificacao).where(
        Notificacao.usuario_id == usuario.id, Notificacao.lida_em.is_(None)))
    nao_vistas = db.scalar(select(func.count()).select_from(Notificacao).where(
        Notificacao.usuario_id == usuario.id, Notificacao.visto_em.is_(None)))
    return Notificacoes(
        itens=[NotificacaoOut(id=n.id, tipo=n.tipo, texto=n.texto, chamado_id=n.chamado_id,
                              chamado_codigo=n.chamado.codigo, chamado_assunto=n.chamado.assunto,
                              autor_nome=n.autor.nome if n.autor else None, criado_em=n.criado_em,
                              lida=n.lida_em is not None) for n in itens],
        nao_lidas=nao_lidas,
        nao_vistas=nao_vistas,
    )


@router.post("/vistas", summary="Abri o sino: tudo o que está nele foi visto (apaga a bolinha)")
def marcar_vistas(db: DB, usuario: UsuarioAtual) -> dict[str, int]:
    return {"vistas": servico.marcar_vistas(db, usuario)}


@router.post("/lidas", summary="Marcar como lidas (todas, algumas ou as de um chamado)")
def marcar_lidas(dados: MarcarLidas, db: DB, usuario: UsuarioAtual) -> dict[str, int]:
    return {"marcadas": servico.marcar_lidas(db, usuario, ids=dados.ids, chamado_id=dados.chamado_id)}


@router.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar um aviso")
def apagar(id_: int, db: DB, usuario: UsuarioAtual) -> None:
    if not servico.apagar(db, usuario, ids=[id_]):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notificação não encontrada.")


@router.delete("", summary="Limpar o sino (todos os avisos, ou só os lidos)")
def limpar(db: DB, usuario: UsuarioAtual, so_lidas: bool = False) -> dict[str, int]:
    return {"apagadas": servico.apagar(db, usuario, so_lidas=so_lidas)}
