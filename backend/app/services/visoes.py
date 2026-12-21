"""Visões salvas: filtros da lista de chamados guardados com nome (pessoais ou compartilhadas)."""

import json

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Usuario, VisaoSalva


def visiveis(usuario: Usuario):
    """Condição das visões que o usuário enxerga: as compartilhadas e as dele."""
    return or_(VisaoSalva.usuario_id.is_(None), VisaoSalva.usuario_id == usuario.id)


def obter_visivel(db: Session, usuario: Usuario, id_: int) -> VisaoSalva:
    """404 (e não 403) para a visão pessoal de outra pessoa: nem confirma que ela existe."""
    visao = db.scalar(select(VisaoSalva).where(VisaoSalva.id == id_, visiveis(usuario)))
    if visao is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Visão {id_} não encontrada.")
    return visao


def filtros_da_visao(db: Session, usuario: Usuario, id_: int) -> dict:
    return json.loads(obter_visivel(db, usuario, id_).filtros)
