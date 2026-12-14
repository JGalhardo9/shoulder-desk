"""Consulta de usuários (somente leitura).
O cadastro de usuários entra com o login (parte 11)."""

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.usuario_atual import OperadorAtual, UsuarioAtual
from app.db import get_db
from app.models import GrupoOperador, Perfil, Usuario

router = APIRouter(prefix="/usuarios", tags=["Usuários"])


class UsuarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    email: str
    perfil: Perfil
    unidade_id: int | None
    grupos_ids: list[int]
    ativo: bool


def _out(u: Usuario) -> UsuarioOut:
    return UsuarioOut(id=u.id, nome=u.nome, email=u.email, perfil=u.perfil, unidade_id=u.unidade_id,
                      grupos_ids=[g.id for g in u.grupos], ativo=u.ativo)


@router.get("/eu", response_model=UsuarioOut, summary="Usuário atual")
def eu(usuario: UsuarioAtual):
    return _out(usuario)


@router.get("", response_model=list[UsuarioOut], summary="Listar usuários (operador)")
def listar(_: OperadorAtual, perfil: Perfil | None = None, grupo_id: int | None = None,
           ativo: bool | None = True, db: Session = Depends(get_db)):
    consulta = select(Usuario).order_by(Usuario.nome)
    if perfil is not None:
        consulta = consulta.where(Usuario.perfil == perfil)
    if grupo_id is not None:
        consulta = consulta.join(GrupoOperador, GrupoOperador.usuario_id == Usuario.id).where(
            GrupoOperador.grupo_id == grupo_id)
    if ativo is not None:
        consulta = consulta.where(Usuario.ativo == ativo)
    return [_out(u) for u in db.scalars(consulta)]
