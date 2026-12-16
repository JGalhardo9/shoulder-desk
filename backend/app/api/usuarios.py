"""Usuários e acessos.

Consulta: operadores. Criar/alterar (perfil, unidade, equipes, ativo): só administradores.
Com o login Google (parte 11) o usuário entra pelo e-mail cadastrado aqui.
"""

import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.usuario_atual import AdminAtual, OperadorAtual, UsuarioAtual
from app.db import get_db
from app.models import Grupo, GrupoOperador, Perfil, Unidade, Usuario

router = APIRouter(prefix="/usuarios", tags=["Usuários"])
DB = Annotated[Session, Depends(get_db)]

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class UsuarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    email: str
    perfil: Perfil
    unidade_id: int | None
    grupos_ids: list[int]
    ativo: bool


class UsuarioSalvar(BaseModel):
    nome: str | None = Field(None, min_length=1, max_length=150)
    email: str | None = Field(None, max_length=200)
    perfil: Perfil | None = None
    unidade_id: int | None = None
    grupos_ids: list[int] | None = None
    ativo: bool | None = None

    @field_validator("nome")
    @classmethod
    def _nome(cls, v: str | None) -> str | None:
        if v is not None and not v.strip():
            raise ValueError("Informe o nome.")
        return v.strip() if v else v

    @field_validator("email")
    @classmethod
    def _email(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip().lower()
        if not EMAIL.match(v):
            raise ValueError("E-mail inválido.")
        return v


class UsuarioCriar(UsuarioSalvar):
    nome: str = Field(min_length=1, max_length=150)
    email: str = Field(max_length=200)
    perfil: Perfil = Perfil.SOLICITANTE


def _out(u: Usuario) -> UsuarioOut:
    return UsuarioOut(id=u.id, nome=u.nome, email=u.email, perfil=u.perfil, unidade_id=u.unidade_id,
                      grupos_ids=sorted(g.id for g in u.grupos), ativo=u.ativo)


def _erro(msg: str, codigo: int = status.HTTP_422_UNPROCESSABLE_CONTENT):
    raise HTTPException(codigo, msg)


def _aplicar(db: Session, u: Usuario, dados: UsuarioSalvar, campos: set[str]) -> None:
    if "email" in campos and dados.email:
        outro = db.scalar(select(Usuario.id).where(func.lower(Usuario.email) == dados.email, Usuario.id != (u.id or 0)))
        if outro:
            _erro("Já existe um usuário com este e-mail.", status.HTTP_409_CONFLICT)
        u.email = dados.email
    if "nome" in campos and dados.nome:
        u.nome = dados.nome
    if "perfil" in campos and dados.perfil:
        u.perfil = dados.perfil
    if "ativo" in campos and dados.ativo is not None:
        u.ativo = dados.ativo
    if "unidade_id" in campos:
        if dados.unidade_id is not None and db.get(Unidade, dados.unidade_id) is None:
            _erro("Unidade não encontrada.")
        u.unidade_id = dados.unidade_id
    if "grupos_ids" in campos and dados.grupos_ids is not None:
        grupos = list(db.scalars(select(Grupo).where(Grupo.id.in_(dados.grupos_ids))))
        if len(grupos) != len(set(dados.grupos_ids)):
            _erro("Equipe não encontrada.")
        u.grupos = grupos
    # equipes são de quem atende: solicitante não fica em equipe
    if u.perfil == Perfil.SOLICITANTE:
        u.grupos = []


def _restam_admins(db: Session, exceto: int) -> int:
    return db.scalar(select(func.count(Usuario.id)).where(
        Usuario.perfil == Perfil.ADMINISTRADOR, Usuario.ativo.is_(True), Usuario.id != exceto)) or 0


@router.get("/eu", response_model=UsuarioOut, summary="Usuário atual")
def eu(usuario: UsuarioAtual):
    return _out(usuario)


@router.get("", response_model=list[UsuarioOut], summary="Listar usuários (operador)")
def listar(db: DB, _: OperadorAtual, perfil: Perfil | None = None, grupo_id: int | None = None,
           ativo: bool | None = True, busca: str | None = None):
    consulta = select(Usuario).order_by(Usuario.nome)
    if perfil is not None:
        consulta = consulta.where(Usuario.perfil == perfil)
    if grupo_id is not None:
        consulta = consulta.join(GrupoOperador, GrupoOperador.usuario_id == Usuario.id).where(
            GrupoOperador.grupo_id == grupo_id)
    if ativo is not None:
        consulta = consulta.where(Usuario.ativo == ativo)
    if busca and busca.strip():
        termo = f"%{busca.strip()}%"
        consulta = consulta.where(or_(Usuario.nome.ilike(termo), Usuario.email.ilike(termo)))
    return [_out(u) for u in db.scalars(consulta)]


@router.post("", response_model=UsuarioOut, status_code=status.HTTP_201_CREATED, summary="Dar acesso (admin)")
def criar(dados: UsuarioCriar, db: DB, _: AdminAtual):
    u = Usuario(nome=dados.nome, email=dados.email, perfil=dados.perfil)
    _aplicar(db, u, dados, dados.model_fields_set | {"nome", "email", "perfil"})
    db.add(u)
    db.commit()
    return _out(u)


@router.patch("/{id_}", response_model=UsuarioOut, summary="Alterar acesso (admin)")
def alterar(id_: int, dados: UsuarioSalvar, db: DB, admin: AdminAtual):
    u = db.get(Usuario, id_)
    if u is None:
        _erro("Usuário não encontrado.", status.HTTP_404_NOT_FOUND)
    perde_admin = (dados.perfil not in (None, Perfil.ADMINISTRADOR)) or dados.ativo is False
    if u.id == admin.id and perde_admin:
        _erro("Você não pode tirar o seu próprio acesso de administrador.")
    if u.perfil == Perfil.ADMINISTRADOR and u.ativo and perde_admin and _restam_admins(db, u.id) == 0:
        _erro("É preciso manter pelo menos um administrador ativo.")
    _aplicar(db, u, dados, dados.model_fields_set)
    db.commit()
    return _out(u)
