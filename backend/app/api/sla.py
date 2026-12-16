"""Configuração do SLA: prazos por prioridade, expediente e feriados.
Ler: qualquer usuário logado. Alterar: só administrador (cadastro_protegido)."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import extract, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.comum import Texto
from app.db import get_db
from app.models import Expediente, Feriado, Sla

DB = Annotated[Session, Depends(get_db)]
DIAS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"]


# ---------------------------------------------------------------------------
# Prazos por prioridade
# ---------------------------------------------------------------------------

prazos = APIRouter(prefix="/sla", tags=["SLA"])


class PrioridadeSla(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    cor: str | None


class SlaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    prioridade: PrioridadeSla
    minutos: int
    ativo: bool


class SlaAlterar(BaseModel):
    nome: Texto(100) | None = None
    minutos: int | None = Field(None, ge=1, le=60 * 24 * 60)
    ativo: bool | None = None


@prazos.get("", response_model=list[SlaOut], summary="Prazos por prioridade")
def listar_sla(db: DB):
    return db.scalars(select(Sla).order_by(Sla.prioridade_id, Sla.id)).all()


@prazos.patch("/{id_}", response_model=SlaOut, summary="Alterar o prazo (vale para chamados novos)")
def alterar_sla(id_: int, dados: SlaAlterar, db: DB):
    sla = db.get(Sla, id_)
    if sla is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "SLA não encontrado.")
    for campo, valor in dados.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(sla, campo, valor)
    db.commit()
    return sla


# ---------------------------------------------------------------------------
# Expediente
# ---------------------------------------------------------------------------

expediente = APIRouter(prefix="/expediente", tags=["SLA"])


def _hora(minutos: int) -> str:
    return f"{minutos // 60:02d}:{minutos % 60:02d}"


def _minutos(hora: str) -> int:
    h, m = hora.split(":")
    return int(h) * 60 + int(m)


class DiaExpediente(BaseModel):
    dia_semana: int = Field(ge=0, le=6)
    nome: str = ""
    aberto: bool
    inicio: str = Field("08:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    fim: str = Field("18:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$|^24:00$")

    @model_validator(mode="after")
    def _horario(self):
        if self.aberto and _minutos(self.fim) <= _minutos(self.inicio):
            raise ValueError(f"{DIAS[self.dia_semana]}: o fim precisa ser depois do início.")
        return self


@expediente.get("", response_model=list[DiaExpediente], summary="Expediente da semana")
def ver_expediente(db: DB):
    dias = {e.dia_semana: e for e in db.scalars(select(Expediente))}
    return [
        DiaExpediente(dia_semana=d, nome=DIAS[d], aberto=d in dias,
                      inicio=_hora(dias[d].inicio) if d in dias else "08:00",
                      fim=_hora(dias[d].fim) if d in dias else "18:00")
        for d in range(7)
    ]


@expediente.put("", response_model=list[DiaExpediente], summary="Salvar o expediente da semana")
def salvar_expediente(dias: list[DiaExpediente], db: DB):
    if len({d.dia_semana for d in dias}) != len(dias):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Dia da semana repetido.")
    atuais = {e.dia_semana: e for e in db.scalars(select(Expediente))}
    for d in dias:
        linha = atuais.get(d.dia_semana)
        if not d.aberto:
            if linha is not None:
                db.delete(linha)
            continue
        if linha is None:
            linha = Expediente(dia_semana=d.dia_semana)
            db.add(linha)
        linha.inicio, linha.fim = _minutos(d.inicio), _minutos(d.fim)
    db.commit()
    return ver_expediente(db)


# ---------------------------------------------------------------------------
# Feriados
# ---------------------------------------------------------------------------

feriados = APIRouter(prefix="/feriados", tags=["SLA"])


class FeriadoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    data: date
    nome: str


class FeriadoSalvar(BaseModel):
    data: date
    nome: Texto(100)

    @field_validator("data")
    @classmethod
    def _ano(cls, v: date) -> date:
        if not 2000 <= v.year <= 2100:
            raise ValueError("Data fora do intervalo.")
        return v


@feriados.get("", response_model=list[FeriadoOut], summary="Feriados (filtro por ano)")
def listar_feriados(db: DB, ano: int | None = None):
    consulta = select(Feriado).order_by(Feriado.data)
    if ano is not None:
        consulta = consulta.where(extract("year", Feriado.data) == ano)
    return db.scalars(consulta).all()


def _gravar(db: Session, feriado: Feriado) -> Feriado:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Já existe um feriado nessa data.") from None
    db.refresh(feriado)
    return feriado


@feriados.post("", response_model=FeriadoOut, status_code=status.HTTP_201_CREATED, summary="Novo feriado")
def criar_feriado(dados: FeriadoSalvar, db: DB):
    feriado = Feriado(**dados.model_dump())
    db.add(feriado)
    return _gravar(db, feriado)


@feriados.patch("/{id_}", response_model=FeriadoOut, summary="Alterar feriado")
def alterar_feriado(id_: int, dados: FeriadoSalvar, db: DB):
    feriado = db.get(Feriado, id_)
    if feriado is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Feriado não encontrado.")
    feriado.data, feriado.nome = dados.data, dados.nome
    return _gravar(db, feriado)


@feriados.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Remover feriado")
def remover_feriado(id_: int, db: DB):
    feriado = db.get(Feriado, id_)
    if feriado is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Feriado não encontrado.")
    db.delete(feriado)
    db.commit()


routers = [prazos, expediente, feriados]
