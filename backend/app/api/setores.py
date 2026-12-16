"""Setores (TI, Fiscal, RH...) e áreas (grupos de atendimento).

No "Criar Chamado" o solicitante escolhe o setor, depois a área que resolve, depois o assunto.

    /api/setores   GET (lista) · GET/{id} · POST · PATCH/{id} · DELETE/{id}
    /api/grupos    idem; cada área diz a que setor pertence e o que resolve
"""

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.comum import Texto, apagar, garantir_unico, obter_ou_404, salvar
from app.db import get_db
from app.models import Grupo, Setor

# ícones que a tela sabe desenhar
ICONES = ("computador", "recibo", "pessoas", "dinheiro", "caminhao", "loja", "megafone", "predio",
          "balanca", "ferramenta", "camisa", "carrinho",
          # mais usados nas equipes
          "codigo", "dados", "rede", "wifi", "atendimento", "digital", "grafico", "escudo", "nuvem", "impressora")
Icone = Field(None, pattern=f"^({'|'.join(ICONES)})$")

# =============================================================================
# Setores
# =============================================================================

setores = APIRouter(prefix="/setores", tags=["Setores"])


class SetorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    descricao: str | None
    icone: str | None
    ordem: int
    ativo: bool
    total_areas: int = 0


class SetorCriar(BaseModel):
    nome: Texto(100)
    descricao: Texto(300) | None = None
    icone: str | None = Icone
    ordem: int = Field(0, ge=0, le=999)


class SetorAlterar(BaseModel):
    nome: Texto(100) | None = None
    descricao: Texto(300) | None = None
    icone: str | None = Icone
    ordem: int | None = Field(None, ge=0, le=999)
    ativo: bool | None = None


def _setor_out(s: Setor) -> SetorOut:
    return SetorOut.model_validate(s).model_copy(update={"total_areas": len(s.grupos)})


@setores.get("", response_model=list[SetorOut], summary="Listar setores")
def listar_setores(ativo: bool | None = None, busca: str | None = None, db: Session = Depends(get_db)):
    consulta = select(Setor).order_by(Setor.ordem, Setor.nome)
    if ativo is not None:
        consulta = consulta.where(Setor.ativo == ativo)
    if busca:
        consulta = consulta.where(Setor.nome.ilike(f"%{busca.strip()}%"))
    return [_setor_out(s) for s in db.scalars(consulta)]


@setores.get("/{id_}", response_model=SetorOut, summary="Detalhe")
def detalhe_setor(id_: int, db: Session = Depends(get_db)):
    return _setor_out(obter_ou_404(db, Setor, id_, "Setor"))


@setores.post("", response_model=SetorOut, status_code=status.HTTP_201_CREATED, summary="Criar")
def criar_setor(dados: SetorCriar, db: Session = Depends(get_db)):
    garantir_unico(db, Setor, Setor.nome, dados.nome)
    obj = Setor(**dados.model_dump())
    db.add(obj)
    return _setor_out(salvar(db, obj))


@setores.patch("/{id_}", response_model=SetorOut, summary="Alterar / ativar / desativar")
def alterar_setor(id_: int, dados: SetorAlterar, db: Session = Depends(get_db)):
    obj = obter_ou_404(db, Setor, id_, "Setor")
    alteracoes = dados.model_dump(exclude_unset=True)
    if alteracoes.get("nome"):
        garantir_unico(db, Setor, Setor.nome, alteracoes["nome"], ignorar_id=id_)
    for campo, valor in alteracoes.items():
        if valor is not None or campo in ("descricao", "icone"):
            setattr(obj, campo, valor)
    return _setor_out(salvar(db, obj))


@setores.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar (as áreas ficam sem setor)")
def apagar_setor(id_: int, db: Session = Depends(get_db)):
    obj = obter_ou_404(db, Setor, id_, "Setor")
    apagar(db, obj, obj.nome, anular=("Grupo.SetorId",))


# =============================================================================
# Áreas (grupos de atendimento)
# =============================================================================

grupos = APIRouter(prefix="/grupos", tags=["Grupos"])


class GrupoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    setor_id: int | None
    setor_nome: str | None = None
    descricao: str | None
    icone: str | None
    ativo: bool


class GrupoCriar(BaseModel):
    nome: Texto(100)
    setor_id: int | None = None
    descricao: Texto(300) | None = None
    icone: str | None = Icone


class GrupoAlterar(BaseModel):
    nome: Texto(100) | None = None
    setor_id: int | None = None
    descricao: Texto(300) | None = None
    icone: str | None = Icone
    ativo: bool | None = None


def _grupo_out(g: Grupo) -> GrupoOut:
    return GrupoOut.model_validate(g).model_copy(update={"setor_nome": g.setor.nome if g.setor else None})


@grupos.get("", response_model=list[GrupoOut], summary="Listar grupos")
def listar_grupos(ativo: bool | None = None, busca: str | None = None, setor_id: int | None = None,
                  db: Session = Depends(get_db)):
    consulta = select(Grupo).order_by(Grupo.nome)
    if ativo is not None:
        consulta = consulta.where(Grupo.ativo == ativo)
    if setor_id is not None:
        consulta = consulta.where(Grupo.setor_id == setor_id)
    if busca:
        consulta = consulta.where(Grupo.nome.ilike(f"%{busca.strip()}%"))
    return [_grupo_out(g) for g in db.scalars(consulta)]


@grupos.get("/{id_}", response_model=GrupoOut, summary="Detalhe")
def detalhe_grupo(id_: int, db: Session = Depends(get_db)):
    return _grupo_out(obter_ou_404(db, Grupo, id_, "Grupo"))


@grupos.post("", response_model=GrupoOut, status_code=status.HTTP_201_CREATED, summary="Criar")
def criar_grupo(dados: GrupoCriar, db: Session = Depends(get_db)):
    garantir_unico(db, Grupo, Grupo.nome, dados.nome)
    if dados.setor_id is not None:
        obter_ou_404(db, Setor, dados.setor_id, "Setor")
    obj = Grupo(**dados.model_dump())
    db.add(obj)
    return _grupo_out(salvar(db, obj))


@grupos.patch("/{id_}", response_model=GrupoOut, summary="Alterar / ativar / desativar")
def alterar_grupo(id_: int, dados: GrupoAlterar, db: Session = Depends(get_db)):
    obj = obter_ou_404(db, Grupo, id_, "Grupo")
    alteracoes = dados.model_dump(exclude_unset=True)
    if alteracoes.get("nome"):
        garantir_unico(db, Grupo, Grupo.nome, alteracoes["nome"], ignorar_id=id_)
    if alteracoes.get("setor_id") is not None:
        obter_ou_404(db, Setor, alteracoes["setor_id"], "Setor")
    for campo, valor in alteracoes.items():
        if valor is not None or campo in ("descricao", "setor_id", "icone"):
            setattr(obj, campo, valor)
    salvar(db, obj)
    db.refresh(obj)
    return _grupo_out(obj)


@grupos.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar (se não estiver em uso)")
def apagar_grupo(id_: int, db: Session = Depends(get_db)):
    obj = obter_ou_404(db, Grupo, id_, "Grupo")
    apagar(db, obj, obj.nome, ligacoes=("GrupoOperador",))


routers = [setores, grupos]
