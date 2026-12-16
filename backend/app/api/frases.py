"""Frases prontas: cada operador tem as suas (só ele vê, cria, altera e usa)."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.comum import Texto, obter_ou_404, salvar
from app.api.usuario_atual import OperadorAtual
from app.db import get_db
from app.models import AutoCategoria, FrasePronta, Interacao, Usuario

router = APIRouter(prefix="/frases-prontas", tags=["Frases prontas"])
DB = Annotated[Session, Depends(get_db)]


class FraseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    texto: str
    auto_categoria_id: int | None
    ativo: bool


class FraseCriar(BaseModel):
    nome: Texto(150)
    texto: Texto()
    auto_categoria_id: int | None = None


class FraseAlterar(BaseModel):
    nome: Texto(150) | None = None
    texto: Texto() | None = None
    auto_categoria_id: int | None = None
    ativo: bool | None = None


def frase_do_usuario(db: Session, id_: int, usuario: Usuario) -> FrasePronta:
    """A frase, se for de quem pede; senão 404 (a frase dos outros "não existe" para ele)."""
    frase = db.get(FrasePronta, id_)
    if frase is None or frase.usuario_id != usuario.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Frase pronta não encontrada.")
    return frase


@router.get("", response_model=list[FraseOut], summary="Minhas frases prontas")
def listar(db: DB, usuario: OperadorAtual, auto_categoria_id: int | None = None, ativo: bool | None = None,
           busca: str | None = None):
    consulta = select(FrasePronta).where(FrasePronta.usuario_id == usuario.id).order_by(FrasePronta.nome)
    if auto_categoria_id is not None:
        # as do assunto + as gerais (sem assunto)
        consulta = consulta.where((FrasePronta.auto_categoria_id == auto_categoria_id)
                                  | FrasePronta.auto_categoria_id.is_(None))
    if ativo is not None:
        consulta = consulta.where(FrasePronta.ativo == ativo)
    if busca:
        consulta = consulta.where(FrasePronta.nome.ilike(f"%{busca.strip()}%"))
    return db.scalars(consulta).all()


@router.get("/{id_}", response_model=FraseOut, summary="Detalhe")
def detalhe(id_: int, db: DB, usuario: OperadorAtual):
    return frase_do_usuario(db, id_, usuario)


@router.post("", response_model=FraseOut, status_code=status.HTTP_201_CREATED, summary="Criar")
def criar(dados: FraseCriar, db: DB, usuario: OperadorAtual):
    if dados.auto_categoria_id is not None:
        obter_ou_404(db, AutoCategoria, dados.auto_categoria_id, "Auto-categoria")
    obj = FrasePronta(**dados.model_dump(), usuario_id=usuario.id)
    db.add(obj)
    return salvar(db, obj)


@router.patch("/{id_}", response_model=FraseOut, summary="Alterar / ativar / desativar")
def alterar(id_: int, dados: FraseAlterar, db: DB, usuario: OperadorAtual):
    obj = frase_do_usuario(db, id_, usuario)
    alteracoes = dados.model_dump(exclude_unset=True)
    if alteracoes.get("auto_categoria_id") is not None:
        obter_ou_404(db, AutoCategoria, alteracoes["auto_categoria_id"], "Auto-categoria")
    for campo, valor in alteracoes.items():
        if valor is not None or campo == "auto_categoria_id":
            setattr(obj, campo, valor)
    return salvar(db, obj)


@router.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar")
def apagar(id_: int, db: DB, usuario: OperadorAtual):
    """Apaga de vez. As respostas que já usaram a frase continuam com o texto; só perdem o vínculo."""
    frase = frase_do_usuario(db, id_, usuario)
    db.execute(update(Interacao).where(Interacao.frase_pronta_id == frase.id).values(frase_pronta_id=None))
    db.delete(frase)
    db.commit()
