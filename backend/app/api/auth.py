"""Configuração pública do login (o frontend lê ao abrir)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.models import Usuario

router = APIRouter(prefix="/auth", tags=["Login"])


class ConfigLogin(BaseModel):
    modo: str  # "dev" ou "okta"
    issuer: str | None = None
    client_id: str | None = None


@router.get("/config", response_model=ConfigLogin, summary="Como o frontend deve fazer login")
def config():
    cfg = get_settings()
    if cfg.usa_okta:
        return ConfigLogin(modo="okta", issuer=cfg.okta_issuer, client_id=cfg.okta_client_id)
    return ConfigLogin(modo="dev")


# os três usuários da demonstração (carga inicial): Admin, Operador e Loja
IDS_TESTE = (1, 2, 3)


class PerfilTeste(BaseModel):
    id: int
    nome: str
    perfil: str


@router.get("/perfis-teste", response_model=list[PerfilTeste], summary="Usuários da demonstração (só no modo dev)")
def perfis_teste(db: Annotated[Session, Depends(get_db)]):
    """Nomes atuais (como estão em Acessos) para a tela de login e o "Trocar perfil"."""
    if get_settings().usa_okta:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Só existe no modo de demonstração.")
    usuarios = db.scalars(select(Usuario).where(Usuario.id.in_(IDS_TESTE))).all()
    return [PerfilTeste(id=u.id, nome=u.nome, perfil=u.perfil) for u in sorted(usuarios, key=lambda u: u.id)]
