"""Cadastros simples (Id, Nome, Ativo): mesmas rotas para todos.

Para cada cadastro:
    GET    /api/<recurso>?ativo=&busca=   lista (ordenada por nome)
    GET    /api/<recurso>/{id}            um registro
    POST   /api/<recurso>                 cria
    PATCH  /api/<recurso>/{id}            altera nome e/ou ativo (desativar = ativo: false)
Não existe DELETE: cadastros são desativados para não perder o histórico dos chamados.
"""

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, create_model
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.comum import Texto, garantir_unico, obter_ou_404, salvar
from app.db import get_db
from app.models import Canal, Catalogo, Categoria, Causa, FormaAtendimento, Grupo, Terceiro, Tipo, TipoOcorrencia


class CadastroOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    ativo: bool


def criar_router(modelo, caminho: str, titulo: str) -> APIRouter:
    tamanho = modelo.__table__.c.nome.type.length
    Nome = Texto(tamanho)
    Criar = create_model(f"{modelo.__name__}Criar", nome=(Nome, ...))
    Alterar = create_model(f"{modelo.__name__}Alterar", nome=(Nome | None, None), ativo=(bool | None, None))

    router = APIRouter(prefix=f"/{caminho}", tags=[titulo])

    @router.get("", response_model=list[CadastroOut], summary=f"Listar {titulo.lower()}")
    def listar(ativo: bool | None = None, busca: str | None = None, db: Session = Depends(get_db)):
        consulta = select(modelo).order_by(modelo.nome)
        if ativo is not None:
            consulta = consulta.where(modelo.ativo == ativo)
        if busca:
            consulta = consulta.where(modelo.nome.ilike(f"%{busca.strip()}%"))
        return db.scalars(consulta).all()

    @router.get("/{id_}", response_model=CadastroOut, summary="Detalhe")
    def detalhe(id_: int, db: Session = Depends(get_db)):
        return obter_ou_404(db, modelo, id_, titulo)

    @router.post("", response_model=CadastroOut, status_code=status.HTTP_201_CREATED, summary="Criar")
    def criar(dados: Criar, db: Session = Depends(get_db)):
        garantir_unico(db, modelo, modelo.nome, dados.nome)
        obj = modelo(nome=dados.nome)
        db.add(obj)
        return salvar(db, obj)

    @router.patch("/{id_}", response_model=CadastroOut, summary="Alterar / ativar / desativar")
    def alterar(id_: int, dados: Alterar, db: Session = Depends(get_db)):
        obj = obter_ou_404(db, modelo, id_, titulo)
        if dados.nome is not None:
            garantir_unico(db, modelo, modelo.nome, dados.nome, ignorar_id=id_)
            obj.nome = dados.nome
        if dados.ativo is not None:
            obj.ativo = dados.ativo
        return salvar(db, obj)

    return router


CADASTROS_SIMPLES = [
    (Categoria, "categorias", "Categorias"),
    (Tipo, "tipos", "Tipos"),
    (Canal, "canais", "Canais"),
    (TipoOcorrencia, "tipos-ocorrencia", "Tipos de ocorrência"),
    (FormaAtendimento, "formas-atendimento", "Formas de atendimento"),
    (Causa, "causas", "Causas"),
    (Grupo, "grupos", "Grupos"),
    (Terceiro, "terceiros", "Terceiros"),
    (Catalogo, "catalogos", "Catálogos"),
]

routers = [criar_router(*c) for c in CADASTROS_SIMPLES]
