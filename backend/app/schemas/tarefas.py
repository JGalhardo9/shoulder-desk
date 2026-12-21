"""Contratos (entrada e saída) de app/api/tarefas.py."""

from datetime import datetime
from typing import Literal

from fastapi import status
from pydantic import BaseModel, ConfigDict, Field

from app.schemas.comum import Texto


Acao = Literal["FECHAR", "LEMBRETE"]


class Ref(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str


class TarefaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    ativo: bool
    acao: Acao
    status: Ref
    grupo: Ref | None
    dias_parado: int
    status_destino: Ref | None
    causa: Ref | None
    mensagem: str | None
    limite_por_execucao: int
    intervalo_minutos: int
    proxima_execucao_em: datetime | None
    ultima_execucao_em: datetime | None
    ultima_quantidade: int | None
    ultimo_erro: str | None
    criado_em: datetime


class TarefaCriar(BaseModel):
    nome: Texto(150)
    ativo: bool = True
    acao: Acao
    status_id: int
    grupo_id: int | None = None
    dias_parado: int = Field(ge=1, le=3650)
    status_destino_id: int | None = Field(None, description="FECHAR: status finalizado ou cancelado")
    causa_id: int | None = Field(None, description="FECHAR finalizando: causa")
    mensagem: Texto(500) | None = None
    limite_por_execucao: int = Field(50, ge=1, le=500)
    intervalo_minutos: int = Field(60, ge=1, le=60 * 24 * 7)


class TarefaAlterar(BaseModel):
    nome: Texto(150) | None = None
    ativo: bool | None = None
    acao: Acao | None = None
    status_id: int | None = None
    grupo_id: int | None = None
    dias_parado: int | None = Field(None, ge=1, le=3650)
    status_destino_id: int | None = None
    causa_id: int | None = None
    mensagem: Texto(500) | None = None
    limite_por_execucao: int | None = Field(None, ge=1, le=500)
    intervalo_minutos: int | None = Field(None, ge=1, le=60 * 24 * 7)


class ExecucaoOut(BaseModel):
    analisados: int
    tratados: int
    erros: int
