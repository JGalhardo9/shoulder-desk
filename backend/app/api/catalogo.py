"""Catálogo de assuntos para abrir chamado (leitura).

Cada item é uma auto-categoria ativa: ao escolher, o chamado já nasce com grupo,
classificação e prioridade. O cadastro das auto-categorias entra na parte 9.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.usuario_atual import UsuarioAtual
from app.db import get_db
from app.models import AutoCategoria, Catalogo, MatrizPrioridade
from app.schemas.chamados import PrioridadeRef, Ref

router = APIRouter(prefix="/catalogo", tags=["Catálogo"])
DB = Annotated[Session, Depends(get_db)]


class ItemCatalogo(Ref):
    """`nome` é o assunto completo; `caminho` são as partes separadas por " - "."""

    caminho: list[str]
    descricao: str | None
    catalogos: list[Ref]
    grupo: Ref
    prioridade: PrioridadeRef
    impacto: int
    urgencia: int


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
        .options(selectinload(AutoCategoria.catalogos), selectinload(AutoCategoria.grupo))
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
            prioridade=matriz[(ac.impacto, ac.urgencia)],
            impacto=ac.impacto,
            urgencia=ac.urgencia,
        )
        for ac in db.scalars(consulta)
    ]
