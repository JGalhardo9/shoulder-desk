"""Consulta da auditoria do sistema (quem alterou cadastros, SLA e acessos). Só administrador.
Só leitura: a auditoria não tem rota para alterar ou apagar."""

import json
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.usuario_atual import admin_atual
from app.auditoria import REGRAS
from app.db import get_db
from app.models import AuditoriaLog, Usuario
from app.schemas.chamados import DataUTC, Ref

router = APIRouter(prefix="/auditoria", tags=["Auditoria"], dependencies=[Depends(admin_atual)])
DB = Annotated[Session, Depends(get_db)]


class AuditoriaItem(BaseModel):
    id: int
    criado_em: DataUTC
    usuario: Ref | None  # None = sistema
    origem: Literal["USUARIO", "TOKEN", "SISTEMA"]
    area: Literal["CADASTROS", "SLA", "ACESSOS"]
    entidade: str
    registro_id: str
    rotulo: str | None
    acao: Literal["CRIAR", "ALTERAR", "APAGAR"]
    antes: dict | None
    depois: dict | None


class AuditoriaPagina(BaseModel):
    itens: list[AuditoriaItem]
    total: int
    pagina: int
    tamanho: int


@router.get("/entidades", summary="Tabelas auditadas por área (para os filtros)")
def entidades() -> dict[str, list[str]]:
    areas: dict[str, list[str]] = {}
    for modelo, regra in REGRAS.items():
        areas.setdefault(regra.area, []).append(modelo.__table__.name)
    return {a: sorted(v) for a, v in sorted(areas.items())}


@router.get("", response_model=AuditoriaPagina, summary="Consultar a auditoria (mais recentes primeiro)")
def consultar(
    db: DB,
    area: Literal["CADASTROS", "SLA", "ACESSOS"] | None = None,
    entidade: str | None = None,
    registro_id: str | None = None,
    usuario_id: int | None = None,
    acao: Literal["CRIAR", "ALTERAR", "APAGAR"] | None = None,
    de: datetime | None = Query(None, description="A partir de (com fuso, ex.: 2026-12-14T00:00:00-03:00)"),
    ate: datetime | None = Query(None, description="Até (exclusivo)"),
    pagina: int = Query(1, ge=1),
    tamanho: int = Query(50, ge=1, le=200),
):
    filtros = []
    for coluna, valor in [(AuditoriaLog.area, area), (AuditoriaLog.entidade, entidade),
                          (AuditoriaLog.registro_id, registro_id), (AuditoriaLog.usuario_id, usuario_id),
                          (AuditoriaLog.acao, acao)]:
        if valor is not None:
            filtros.append(coluna == valor)
    if de is not None:
        filtros.append(AuditoriaLog.criado_em >= _utc(de))
    if ate is not None:
        filtros.append(AuditoriaLog.criado_em < _utc(ate))

    total = db.scalar(select(func.count(AuditoriaLog.id)).where(*filtros))
    linhas = db.scalars(select(AuditoriaLog).where(*filtros).order_by(AuditoriaLog.id.desc())
                        .offset((pagina - 1) * tamanho).limit(tamanho)).all()
    nomes = {u.id: u.nome for u in db.scalars(select(Usuario).where(Usuario.id.in_({l.usuario_id for l in linhas
                                                                                     if l.usuario_id})))}
    itens = [AuditoriaItem(
        id=l.id, criado_em=l.criado_em, origem=l.origem, area=l.area, entidade=l.entidade,
        registro_id=l.registro_id, rotulo=l.rotulo, acao=l.acao,
        usuario=Ref(id=l.usuario_id, nome=nomes.get(l.usuario_id, "?")) if l.usuario_id else None,
        antes=json.loads(l.antes) if l.antes else None, depois=json.loads(l.depois) if l.depois else None,
    ) for l in linhas]
    return AuditoriaPagina(itens=itens, total=total, pagina=pagina, tamanho=tamanho)


def _utc(d: datetime) -> datetime:
    """Com fuso -> UTC sem fuso (como o banco guarda); sem fuso, já é UTC."""
    from datetime import UTC
    return d.astimezone(UTC).replace(tzinfo=None) if d.tzinfo else d
