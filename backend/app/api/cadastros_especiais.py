"""Cadastros com campos próprios: sub-categorias, status, frases prontas, unidades,
e consulta de prioridades / matriz Impacto x Urgência."""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.comum import Texto, garantir_unico, obter_ou_404, salvar
from app.db import get_db
from app.models import (
    AutoCategoria,
    Categoria,
    FrasePronta,
    MatrizPrioridade,
    Nivel,
    Prioridade,
    SituacaoStatus,
    Status,
    SubCategoria,
    Unidade,
)

Cor = str | None  # validada pelo padrão abaixo
PADRAO_COR = r"^#[0-9A-Fa-f]{6}$"


# =============================================================================
# Sub-categorias
# =============================================================================

sub_categorias = APIRouter(prefix="/sub-categorias", tags=["Sub-categorias"])


class SubCategoriaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    categoria_id: int
    categoria_nome: str
    nome: str
    ativo: bool


class SubCategoriaCriar(BaseModel):
    categoria_id: int
    nome: Texto(100)


class SubCategoriaAlterar(BaseModel):
    categoria_id: int | None = None
    nome: Texto(100) | None = None
    ativo: bool | None = None


def _sub_out(s: SubCategoria) -> SubCategoriaOut:
    return SubCategoriaOut(id=s.id, categoria_id=s.categoria_id, categoria_nome=s.categoria.nome,
                           nome=s.nome, ativo=s.ativo)


@sub_categorias.get("", response_model=list[SubCategoriaOut], summary="Listar sub-categorias")
def listar_sub(categoria_id: int | None = None, ativo: bool | None = None, db: Session = Depends(get_db)):
    consulta = select(SubCategoria).join(SubCategoria.categoria).order_by(Categoria.nome, SubCategoria.nome)
    if categoria_id is not None:
        consulta = consulta.where(SubCategoria.categoria_id == categoria_id)
    if ativo is not None:
        consulta = consulta.where(SubCategoria.ativo == ativo)
    return [_sub_out(s) for s in db.scalars(consulta)]


@sub_categorias.get("/{id_}", response_model=SubCategoriaOut, summary="Detalhe")
def detalhe_sub(id_: int, db: Session = Depends(get_db)):
    return _sub_out(obter_ou_404(db, SubCategoria, id_, "Sub-categoria"))


@sub_categorias.post("", response_model=SubCategoriaOut, status_code=status.HTTP_201_CREATED, summary="Criar")
def criar_sub(dados: SubCategoriaCriar, db: Session = Depends(get_db)):
    obter_ou_404(db, Categoria, dados.categoria_id, "Categoria")
    garantir_unico(db, SubCategoria, SubCategoria.nome, dados.nome, None,
                   SubCategoria.categoria_id == dados.categoria_id)
    obj = SubCategoria(categoria_id=dados.categoria_id, nome=dados.nome)
    db.add(obj)
    return _sub_out(salvar(db, obj))


@sub_categorias.patch("/{id_}", response_model=SubCategoriaOut, summary="Alterar / ativar / desativar")
def alterar_sub(id_: int, dados: SubCategoriaAlterar, db: Session = Depends(get_db)):
    obj = obter_ou_404(db, SubCategoria, id_, "Sub-categoria")
    categoria_id = dados.categoria_id or obj.categoria_id
    if dados.categoria_id is not None:
        obter_ou_404(db, Categoria, dados.categoria_id, "Categoria")
    if dados.nome is not None or dados.categoria_id is not None:
        garantir_unico(db, SubCategoria, SubCategoria.nome, dados.nome or obj.nome, id_,
                       SubCategoria.categoria_id == categoria_id)
    obj.categoria_id = categoria_id
    if dados.nome is not None:
        obj.nome = dados.nome
    if dados.ativo is not None:
        obj.ativo = dados.ativo
    return _sub_out(salvar(db, obj))


# =============================================================================
# Status
# =============================================================================

status_router = APIRouter(prefix="/status", tags=["Status"])


class StatusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    situacao: SituacaoStatus
    inicial: bool
    pausa_sla: bool
    encerra: bool
    frase_padrao: str | None
    icone: str | None
    cor: str | None
    ordem: int
    ativo: bool


class StatusCriar(BaseModel):
    nome: Texto(50)
    situacao: SituacaoStatus = Field(description="A = aberto (SLA corre), P = pausado, F = finalizado, C = cancelado")
    inicial: bool = False
    frase_padrao: Texto(500) | None = None
    icone: Texto(50) | None = None
    cor: Cor = Field(None, pattern=PADRAO_COR)
    ordem: int = 0


class StatusAlterar(BaseModel):
    nome: Texto(50) | None = None
    situacao: SituacaoStatus | None = None
    inicial: bool | None = None
    frase_padrao: Texto(500) | None = None
    icone: Texto(50) | None = None
    cor: Cor = Field(None, pattern=PADRAO_COR)
    ordem: int | None = None
    ativo: bool | None = None


def _validar_inicial(obj: Status) -> None:
    if obj.inicial and (not obj.ativo or obj.situacao != SituacaoStatus.ABERTO):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                            "O status inicial precisa estar ativo e com situação 'A' (aberto).")


def _tornar_unico_inicial(db: Session, obj: Status) -> None:
    """Só pode haver um status inicial: ao marcar um, desmarca os outros."""
    if obj.inicial:
        db.execute(update(Status).where(Status.id != obj.id, Status.inicial).values(inicial=False))


@status_router.get("", response_model=list[StatusOut], summary="Listar status")
def listar_status(ativo: bool | None = None, db: Session = Depends(get_db)):
    consulta = select(Status).order_by(Status.ordem, Status.nome)
    if ativo is not None:
        consulta = consulta.where(Status.ativo == ativo)
    return db.scalars(consulta).all()


@status_router.get("/{id_}", response_model=StatusOut, summary="Detalhe")
def detalhe_status(id_: int, db: Session = Depends(get_db)):
    return obter_ou_404(db, Status, id_, "Status")


@status_router.post("", response_model=StatusOut, status_code=status.HTTP_201_CREATED, summary="Criar")
def criar_status(dados: StatusCriar, db: Session = Depends(get_db)):
    garantir_unico(db, Status, Status.nome, dados.nome)
    obj = Status(**dados.model_dump())
    _validar_inicial(obj)
    db.add(obj)
    db.flush()
    _tornar_unico_inicial(db, obj)
    return salvar(db, obj)


@status_router.patch("/{id_}", response_model=StatusOut, summary="Alterar / ativar / desativar")
def alterar_status(id_: int, dados: StatusAlterar, db: Session = Depends(get_db)):
    obj = obter_ou_404(db, Status, id_, "Status")
    era_inicial = obj.inicial
    alteracoes = dados.model_dump(exclude_unset=True)

    if alteracoes.get("nome"):
        garantir_unico(db, Status, Status.nome, alteracoes["nome"], ignorar_id=id_)
    for campo, valor in alteracoes.items():
        if valor is not None or campo in ("frase_padrao", "icone", "cor"):
            setattr(obj, campo, valor)

    if era_inicial and not obj.inicial:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                            "Para trocar o status inicial, marque outro status como inicial.")
    _validar_inicial(obj)
    _tornar_unico_inicial(db, obj)
    return salvar(db, obj)


# =============================================================================
# Frases prontas
# =============================================================================

frases = APIRouter(prefix="/frases-prontas", tags=["Frases prontas"])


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


@frases.get("", response_model=list[FraseOut], summary="Listar frases prontas")
def listar_frases(auto_categoria_id: int | None = None, ativo: bool | None = None, busca: str | None = None,
                  db: Session = Depends(get_db)):
    consulta = select(FrasePronta).order_by(FrasePronta.nome)
    if auto_categoria_id is not None:
        # frases da auto-categoria + frases gerais (sem auto-categoria)
        consulta = consulta.where((FrasePronta.auto_categoria_id == auto_categoria_id)
                                  | FrasePronta.auto_categoria_id.is_(None))
    if ativo is not None:
        consulta = consulta.where(FrasePronta.ativo == ativo)
    if busca:
        consulta = consulta.where(FrasePronta.nome.ilike(f"%{busca.strip()}%"))
    return db.scalars(consulta).all()


@frases.get("/{id_}", response_model=FraseOut, summary="Detalhe")
def detalhe_frase(id_: int, db: Session = Depends(get_db)):
    return obter_ou_404(db, FrasePronta, id_, "Frase pronta")


@frases.post("", response_model=FraseOut, status_code=status.HTTP_201_CREATED, summary="Criar")
def criar_frase(dados: FraseCriar, db: Session = Depends(get_db)):
    if dados.auto_categoria_id is not None:
        obter_ou_404(db, AutoCategoria, dados.auto_categoria_id, "Auto-categoria")
    obj = FrasePronta(**dados.model_dump())
    db.add(obj)
    return salvar(db, obj)


@frases.patch("/{id_}", response_model=FraseOut, summary="Alterar / ativar / desativar")
def alterar_frase(id_: int, dados: FraseAlterar, db: Session = Depends(get_db)):
    obj = obter_ou_404(db, FrasePronta, id_, "Frase pronta")
    alteracoes = dados.model_dump(exclude_unset=True)
    if alteracoes.get("auto_categoria_id") is not None:
        obter_ou_404(db, AutoCategoria, alteracoes["auto_categoria_id"], "Auto-categoria")
    for campo, valor in alteracoes.items():
        if valor is not None or campo == "auto_categoria_id":
            setattr(obj, campo, valor)
    return salvar(db, obj)


# =============================================================================
# Unidades (lojas / escritórios)
# =============================================================================

unidades = APIRouter(prefix="/unidades", tags=["Unidades"])


class UnidadeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    codigo: str
    nome: str
    marca: str | None
    email: str | None
    ativo: bool


class UnidadeCriar(BaseModel):
    codigo: Texto(20)
    nome: Texto(150)
    marca: Texto(50) | None = None
    email: EmailStr | None = Field(None, max_length=200)


class UnidadeAlterar(BaseModel):
    codigo: Texto(20) | None = None
    nome: Texto(150) | None = None
    marca: Texto(50) | None = None
    email: EmailStr | None = Field(None, max_length=200)
    ativo: bool | None = None


@unidades.get("", response_model=list[UnidadeOut], summary="Listar unidades")
def listar_unidades(ativo: bool | None = None, busca: str | None = None, db: Session = Depends(get_db)):
    consulta = select(Unidade).order_by(Unidade.codigo)
    if ativo is not None:
        consulta = consulta.where(Unidade.ativo == ativo)
    if busca:
        termo = f"%{busca.strip()}%"
        consulta = consulta.where(Unidade.nome.ilike(termo) | Unidade.codigo.ilike(termo))
    return db.scalars(consulta).all()


@unidades.get("/{id_}", response_model=UnidadeOut, summary="Detalhe")
def detalhe_unidade(id_: int, db: Session = Depends(get_db)):
    return obter_ou_404(db, Unidade, id_, "Unidade")


@unidades.post("", response_model=UnidadeOut, status_code=status.HTTP_201_CREATED, summary="Criar")
def criar_unidade(dados: UnidadeCriar, db: Session = Depends(get_db)):
    garantir_unico(db, Unidade, Unidade.codigo, dados.codigo)
    obj = Unidade(**dados.model_dump())
    db.add(obj)
    return salvar(db, obj)


@unidades.patch("/{id_}", response_model=UnidadeOut, summary="Alterar / ativar / desativar")
def alterar_unidade(id_: int, dados: UnidadeAlterar, db: Session = Depends(get_db)):
    obj = obter_ou_404(db, Unidade, id_, "Unidade")
    alteracoes = dados.model_dump(exclude_unset=True)
    if alteracoes.get("codigo"):
        garantir_unico(db, Unidade, Unidade.codigo, alteracoes["codigo"], ignorar_id=id_)
    for campo, valor in alteracoes.items():
        if valor is not None or campo in ("marca", "email"):
            setattr(obj, campo, valor)
    return salvar(db, obj)


# =============================================================================
# Prioridades (somente consulta)
# =============================================================================

prioridades = APIRouter(prefix="/prioridades", tags=["Prioridades"])


class PrioridadeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    cor: str | None


class MatrizOut(BaseModel):
    impacto: Nivel
    urgencia: Nivel
    prioridade: PrioridadeOut


@prioridades.get("", response_model=list[PrioridadeOut], summary="Listar prioridades")
def listar_prioridades(db: Session = Depends(get_db)):
    return db.scalars(select(Prioridade).order_by(Prioridade.id)).all()


@prioridades.get("/matriz", response_model=list[MatrizOut], summary="Matriz Impacto x Urgência")
def matriz(db: Session = Depends(get_db)):
    linhas = db.scalars(select(MatrizPrioridade).order_by(MatrizPrioridade.impacto.desc(),
                                                          MatrizPrioridade.urgencia.desc()))
    return [MatrizOut(impacto=m.impacto, urgencia=m.urgencia, prioridade=m.prioridade) for m in linhas]


@prioridades.get("/calcular", response_model=PrioridadeOut, summary="Prioridade para um Impacto e Urgência")
def calcular(impacto: Nivel, urgencia: Nivel, db: Session = Depends(get_db)):
    """Impacto e urgência: 1 = Baixa, 2 = Média, 3 = Alta."""
    linha = db.get(MatrizPrioridade, (int(impacto), int(urgencia)))
    if linha is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Combinação não cadastrada na matriz.")
    return linha.prioridade


routers = [sub_categorias, status_router, frases, unidades, prioridades]
