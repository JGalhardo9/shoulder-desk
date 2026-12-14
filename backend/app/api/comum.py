"""Funções comuns às rotas."""

from typing import Annotated

from fastapi import HTTPException, status
from pydantic import StringConstraints
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session


def Texto(maximo: int | None = None, minimo: int = 1):
    """Tipo de texto obrigatório: tira espaços das pontas e valida o tamanho."""
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=minimo, max_length=maximo)]


def obter_ou_404(db: Session, modelo, id_: int, nome: str | None = None):
    obj = db.get(modelo, id_)
    if obj is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{nome or modelo.__name__} {id_} não encontrado(a).")
    return obj


def garantir_unico(db: Session, modelo, coluna, valor: str, ignorar_id: int | None = None, *filtros) -> None:
    """Recusa (409) se já existir registro com o mesmo valor, sem diferenciar maiúsculas."""
    consulta = select(modelo.id).where(func.lower(coluna) == valor.lower(), *filtros)
    if ignorar_id is not None:
        consulta = consulta.where(modelo.id != ignorar_id)
    if db.scalar(consulta.limit(1)) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Já existe um registro com '{valor}'.")


def salvar(db: Session, obj=None):
    """Commit; se o banco recusar por duplicidade/chave, devolve 409 em vez de erro 500."""
    try:
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "O banco recusou a gravação (registro duplicado ou referência inválida).") from erro
    if obj is not None:
        db.refresh(obj)
    return obj
