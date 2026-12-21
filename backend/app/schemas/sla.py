"""Contratos (entrada e saída) de app/api/sla.py."""

from datetime import date

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.comum import Texto


DIAS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"]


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
