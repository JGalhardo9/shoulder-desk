"""Catálogo de assuntos para abrir chamado (leitura).

Cada item é uma auto-categoria ativa: ao escolher, o chamado já nasce com grupo,
classificação e prioridade. O cadastro das auto-categorias entra na parte 9.
"""

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.api.comum import obter_ou_404
from app.api.usuario_atual import UsuarioAtual
from app.db import get_db
from app.models import AutoCategoria, AutoCategoriaCampoExtra, Catalogo, Chamado, Grupo, MatrizPrioridade, Status
from app.models.base import agora_utc
from app.services.chamados import ENCERRADOS
from app.schemas.catalogo import CampoExtraOut, ItemCatalogo, Repeticao

router = APIRouter(prefix="/catalogo", tags=["Catálogo"])
DB = Annotated[Session, Depends(get_db)]


@router.get("", response_model=list[ItemCatalogo], summary="Assuntos disponíveis para abrir chamado")
def listar(
    db: DB,
    _: UsuarioAtual,
    catalogo_id: int | None = None,
    busca: str | None = Query(None, description="Trecho do assunto"),
):
    consulta = (
        select(AutoCategoria)
        .where(AutoCategoria.ativo)
        .options(
            selectinload(AutoCategoria.catalogos),
            selectinload(AutoCategoria.grupo).selectinload(Grupo.setor),
            selectinload(AutoCategoria.campos).joinedload(AutoCategoriaCampoExtra.campo),
        )
        .order_by(AutoCategoria.assunto)
    )
    if catalogo_id is not None:
        consulta = consulta.where(AutoCategoria.catalogos.any(Catalogo.id == catalogo_id))
    if busca and busca.strip():
        consulta = consulta.where(AutoCategoria.assunto.ilike(f"%{busca.strip()}%"))

    matriz = {(m.impacto, m.urgencia): m.prioridade for m in db.scalars(select(MatrizPrioridade))}
    return [
        ItemCatalogo(
            id=ac.id,
            nome=ac.assunto,
            caminho=[p.strip() for p in ac.assunto.split(" - ") if p.strip()],
            descricao=ac.descricao,
            catalogos=[c for c in ac.catalogos if c.ativo],
            grupo=ac.grupo,
            setor=ac.grupo.setor if ac.grupo.setor and ac.grupo.setor.ativo else None,
            prioridade=matriz[(ac.impacto, ac.urgencia)],
            impacto=ac.impacto,
            urgencia=ac.urgencia,
            exige_anexo=ac.exige_anexo,
            campos_extras=[
                CampoExtraOut(id=c.id, nome=c.nome, tipo=c.tipo, opcoes=c.lista_opcoes, multipla=c.multipla,
                              obrigatorio=c.obrigatorio, ajuda=c.ajuda, mascara=c.mascara)
                for c in ac.campos_ativos
            ],
        )
        for ac in db.scalars(consulta)
    ]


@router.get("/{id_}/repeticao", response_model=Repeticao, summary="Meus chamados com este assunto")
def repeticao(id_: int, db: DB, usuario: UsuarioAtual, dias: int = Query(15, ge=1, le=90)):
    obter_ou_404(db, AutoCategoria, id_, "Item do catálogo")
    meus = (Chamado.solicitante_id == usuario.id, Chamado.auto_categoria_id == id_)
    abertos = db.scalar(
        select(func.count(Chamado.id)).where(*meus, Chamado.status.has(Status.situacao.not_in(ENCERRADOS)))
    )
    desde = agora_utc() - timedelta(days=dias)
    finalizados = db.scalar(select(func.count(Chamado.id)).where(*meus, Chamado.resolvido_em >= desde))
    return Repeticao(abertos=abertos or 0, finalizados_recentes=finalizados or 0, dias=dias)
