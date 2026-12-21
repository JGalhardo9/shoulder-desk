"""Contratos (entrada e saída) de app/api/ia.py."""

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

from app.schemas.chamados import DataUTC
from app.services import ia_sugestao as ia


class ChamadoBase(BaseModel):
    id: int
    codigo: str


class ConsultaFeita(BaseModel):
    banco: str
    objetivo: str
    sql: str
    linhas: int | None = None
    erro: str | None = None


class JaOcorreuOut(ia.JaOcorreu):
    links: list[ChamadoBase]  # os chamados citados que existem, para virar link


class SugestaoOut(BaseModel):
    id: int
    criado_em: DataUTC
    modelo: str
    resumo: str
    causas: list[ia.Causa]
    ja_ocorreu: JaOcorreuOut
    passos: list[str]
    resposta_sugerida: str
    confianca: Literal["baixa", "media", "alta"]
    consultas_feitas: list[ConsultaFeita]
    consultas: int
    custo_usd: Decimal
    util: bool | None


class SituacaoIa(BaseModel):
    disponivel: bool
    motivo: str | None = None
    sugestao: SugestaoOut | None = None


class Avaliacao(BaseModel):
    util: bool


class ResumoIa(BaseModel):
    total: int
    uteis: int
    nao_uteis: int
    custo_usd: Decimal
