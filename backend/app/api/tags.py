"""Tags (etiquetas internas dos chamados). Só operadores veem e usam.

- Cadastro: operador lê; só administrador cria, altera e apaga.
- No chamado: operador adiciona e remove tags já cadastradas (fica no histórico do chamado).
"""

import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.comum import Texto, apagar, garantir_unico, obter_ou_404, salvar
from app.api.usuario_atual import AdminAtual, OperadorAtual, operador_atual
from app.db import get_db
from app.models import Chamado, ChamadoTag, Tag
from app.services.chamados import garantir_acesso, registrar_log

DB = Annotated[Session, Depends(get_db)]
_COR = re.compile(r"^#[0-9A-Fa-f]{6}$")

tags = APIRouter(prefix="/tags", tags=["Tags"], dependencies=[Depends(operador_atual)])
no_chamado = APIRouter(prefix="/chamados/{chamado_id}/tags", tags=["Tags"])


class TagOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    cor: str | None
    ativo: bool


def _cor(v: str | None) -> str | None:
    if v is not None and not _COR.match(v):
        raise ValueError("A cor deve ser no formato #RRGGBB.")
    return v.upper() if v else v


class TagCriar(BaseModel):
    nome: Texto(50)
    cor: str | None = None

    _c = field_validator("cor")(_cor)


class TagAlterar(BaseModel):
    nome: Texto(50) | None = None
    cor: str | None = None
    ativo: bool | None = None

    _c = field_validator("cor")(_cor)


@tags.get("", response_model=list[TagOut], summary="Listar tags")
def listar(db: DB, ativo: bool | None = None, busca: str | None = None):
    q = select(Tag).order_by(Tag.nome)
    if ativo is not None:
        q = q.where(Tag.ativo == ativo)
    if busca:
        q = q.where(Tag.nome.ilike(f"%{busca.strip()}%"))
    return db.scalars(q).all()


@tags.post("", response_model=TagOut, status_code=status.HTTP_201_CREATED, summary="Criar tag (administrador)")
def criar(dados: TagCriar, db: DB, _: AdminAtual):
    garantir_unico(db, Tag, Tag.nome, dados.nome)
    t = Tag(nome=dados.nome, cor=dados.cor)
    db.add(t)
    try:
        db.commit()
    except IntegrityError as erro:  # outra requisição criou o mesmo nome entre a checagem e o commit
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, f"Já existe uma tag chamada '{dados.nome}'.") from erro
    db.refresh(t)
    return t


@tags.patch("/{id_}", response_model=TagOut, summary="Alterar / ativar / desativar (administrador)")
def alterar(id_: int, dados: TagAlterar, db: DB, _: AdminAtual):
    t = obter_ou_404(db, Tag, id_, "Tag")
    campos = dados.model_dump(exclude_unset=True)
    if campos.get("nome") is not None:
        garantir_unico(db, Tag, Tag.nome, campos["nome"], ignorar_id=id_)
        t.nome = campos["nome"]
    if "cor" in campos:
        t.cor = campos["cor"]  # None limpa a cor
    if campos.get("ativo") is not None:
        t.ativo = campos["ativo"]
    return salvar(db, t)


@tags.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar (sai de todos os chamados)")
def remover(id_: int, db: DB, _: AdminAtual):
    t = obter_ou_404(db, Tag, id_, "Tag")
    apagar(db, t, t.nome, ligacoes=("ChamadoTag",))


# ---------------------------------------------------------------------------
# Tags de um chamado
# ---------------------------------------------------------------------------

class TagAdicionar(BaseModel):
    tag_id: int


@no_chamado.get("", response_model=list[TagOut], summary="Tags do chamado")
def do_chamado(chamado_id: int, db: DB, usuario: OperadorAtual):
    return garantir_acesso(db.get(Chamado, chamado_id), usuario).tags


@no_chamado.post("", response_model=list[TagOut], summary="Adicionar tag ao chamado")
def adicionar(chamado_id: int, dados: TagAdicionar, db: DB, usuario: OperadorAtual):
    chamado = garantir_acesso(db.get(Chamado, chamado_id), usuario)
    tag = obter_ou_404(db, Tag, dados.tag_id, "Tag")
    if db.get(ChamadoTag, (chamado.id, tag.id)) is None:  # repetir não duplica
        if not tag.ativo:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"A tag “{tag.nome}” está desativada.")
        db.add(ChamadoTag(chamado_id=chamado.id, tag_id=tag.id, criado_por_id=usuario.id))
        registrar_log(db, chamado, usuario, "TAG_ADICIONADA", tag_id=tag.id, tag=tag.nome)
        try:
            db.commit()
        except IntegrityError as erro:
            db.rollback()
            # Corrida: outra requisição aplicou a mesma tag primeiro (a PK composta barrou). Já está
            # aplicada, então segue idempotente; o log da vencedora é o único. Outro erro continua 409.
            if db.get(ChamadoTag, (chamado.id, tag.id)) is None:
                raise HTTPException(status.HTTP_409_CONFLICT, "Não foi possível adicionar a tag ao chamado.") from erro
        db.refresh(chamado)
    return chamado.tags


@no_chamado.delete("/{tag_id}", response_model=list[TagOut], summary="Remover tag do chamado")
def remover_do_chamado(chamado_id: int, tag_id: int, db: DB, usuario: OperadorAtual):
    chamado = garantir_acesso(db.get(Chamado, chamado_id), usuario)
    ligacao = db.get(ChamadoTag, (chamado.id, tag_id))
    if ligacao is not None:
        tag = db.get(Tag, tag_id)
        db.delete(ligacao)
        registrar_log(db, chamado, usuario, "TAG_REMOVIDA", tag_id=tag_id, tag=tag.nome if tag else None)
        salvar(db)
        db.refresh(chamado)
    return chamado.tags


routers = [tags, no_chamado]
