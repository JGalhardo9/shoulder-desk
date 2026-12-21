"""Tokens de API pessoais, só para administrador: cada admin cria, vê e revoga os seus. Não funciona com token de API
(um token não cria outro token)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.usuario_atual import AdminAtual, admin_atual
from app.db import get_db
from app.models import ApiToken
from app.models.base import agora_utc
from app.services import tokens_api
from app.schemas.tokens import TokenCriado, TokenCriar, TokenOut

router = APIRouter(prefix="/tokens", tags=["Tokens de API"], dependencies=[Depends(admin_atual)])
DB = Annotated[Session, Depends(get_db)]


def _out(t: ApiToken) -> dict:
    return {"id": t.id, "nome": t.nome, "prefixo": t.prefixo, "escopos": t.escopos.split(","),
            "expira_em": t.expira_em, "ultimo_uso_em": t.ultimo_uso_em, "revogado_em": t.revogado_em,
            "criado_em": t.criado_em}


@router.get("/escopos", summary="Escopos que o meu perfil pode dar a um token")
def escopos(usuario: AdminAtual) -> list[str]:
    return [e for e, minimo in tokens_api.ESCOPOS.items() if tokens_api.peso(usuario.perfil) >= tokens_api.peso(minimo)]


@router.get("", response_model=list[TokenOut], summary="Meus tokens")
def listar(db: DB, usuario: AdminAtual):
    return [_out(t) for t in db.scalars(select(ApiToken).where(ApiToken.usuario_id == usuario.id)
                                        .order_by(ApiToken.id.desc()))]


@router.post("", response_model=TokenCriado, status_code=status.HTTP_201_CREATED, summary="Criar token")
def criar(dados: TokenCriar, db: DB, usuario: AdminAtual):
    t, token = tokens_api.criar(db, usuario, dados.nome, dados.escopos, dados.dias_validade)
    return _out(t) | {"token": token}


@router.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Revogar token")
def revogar(id_: int, db: DB, usuario: AdminAtual):
    t = db.get(ApiToken, id_)
    if t is None or t.usuario_id != usuario.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Token não encontrado.")
    if t.revogado_em is None:
        t.revogado_em = agora_utc()
        db.commit()
