"""Visões salvas da lista de chamados. Abrir uma visão é ``GET /chamados?visao=<id>``: o resultado é o da
listagem normal do usuário (permissões incluídas) com os filtros da visão.

- Pessoal: só o dono vê, altera e apaga.
- Compartilhada: todos veem; só administrador cria, altera e apaga (vai para a auditoria).
"""

import json
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.comum import Texto, garantir_unico, salvar
from app.api.usuario_atual import UsuarioAtual
from app.db import get_db
from app.models import Perfil, Usuario, VisaoSalva
from app.schemas.chamados import FiltrosLista
from app.services.visoes import obter_visivel, visiveis

DB = Annotated[Session, Depends(get_db)]
router = APIRouter(prefix="/visoes", tags=["Visões salvas"])


class VisaoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    compartilhada: bool
    filtros: FiltrosLista
    criado_em: datetime


class VisaoCriar(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nome: Texto(100)
    compartilhada: bool = False
    filtros: FiltrosLista = Field(default_factory=FiltrosLista)


class VisaoAlterar(BaseModel):
    """Não troca o tipo: para virar compartilhada/pessoal, crie outra."""

    model_config = ConfigDict(extra="forbid")
    nome: Texto(100) | None = None
    filtros: FiltrosLista | None = None


def _saida(v: VisaoSalva) -> VisaoOut:
    return VisaoOut(id=v.id, nome=v.nome, compartilhada=v.usuario_id is None,
                    filtros=FiltrosLista.model_validate_json(v.filtros), criado_em=v.criado_em)


def _json(f: FiltrosLista) -> str:
    return json.dumps(f.model_dump(mode="json", exclude_none=True), ensure_ascii=False)


def _exigir_admin(usuario: Usuario) -> None:
    if usuario.perfil != Perfil.ADMINISTRADOR:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Só administrador gerencia visões compartilhadas.")


def _mesmo_dono(v: VisaoSalva):
    return VisaoSalva.usuario_id.is_(None) if v.usuario_id is None else VisaoSalva.usuario_id == v.usuario_id


def _obter_editavel(db: Session, usuario: Usuario, id_: int) -> VisaoSalva:
    v = obter_visivel(db, usuario, id_)
    if v.usuario_id is None:
        _exigir_admin(usuario)
    return v


@router.get("", response_model=list[VisaoOut], summary="Minhas visões (compartilhadas primeiro, depois as pessoais)")
def listar(db: DB, usuario: UsuarioAtual):
    visoes = db.scalars(select(VisaoSalva).where(visiveis(usuario))).all()
    return [_saida(v) for v in sorted(visoes, key=lambda v: (v.usuario_id is not None, v.nome.lower()))]


@router.post("", response_model=VisaoOut, status_code=status.HTTP_201_CREATED, summary="Criar visão")
def criar(dados: VisaoCriar, db: DB, usuario: UsuarioAtual):
    if dados.compartilhada:
        _exigir_admin(usuario)
    v = VisaoSalva(nome=dados.nome, usuario_id=None if dados.compartilhada else usuario.id,
                   filtros=_json(dados.filtros))
    garantir_unico(db, VisaoSalva, VisaoSalva.nome, dados.nome, None, _mesmo_dono(v))
    db.add(v)
    salvar(db, v)
    return _saida(v)


@router.get("/{id_}", response_model=VisaoOut, summary="Ler uma visão")
def ler(id_: int, db: DB, usuario: UsuarioAtual):
    return _saida(obter_visivel(db, usuario, id_))


@router.patch("/{id_}", response_model=VisaoOut, summary="Alterar nome e/ou filtros")
def alterar(id_: int, dados: VisaoAlterar, db: DB, usuario: UsuarioAtual):
    v = _obter_editavel(db, usuario, id_)
    if dados.nome is not None:
        garantir_unico(db, VisaoSalva, VisaoSalva.nome, dados.nome, id_, _mesmo_dono(v))
        v.nome = dados.nome
    if dados.filtros is not None:
        v.filtros = _json(dados.filtros)
    salvar(db, v)
    return _saida(v)


@router.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar visão")
def apagar(id_: int, db: DB, usuario: UsuarioAtual):
    db.delete(_obter_editavel(db, usuario, id_))
    db.commit()
