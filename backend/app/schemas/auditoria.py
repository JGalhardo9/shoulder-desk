"""Contratos (entrada e saída) de app/api/auditoria.py."""

from typing import Literal

from pydantic import BaseModel

from app.schemas.chamados import DataUTC, Ref


class AuditoriaItem(BaseModel):
    id: int
    criado_em: DataUTC
    usuario: Ref | None  # None = sistema
    origem: Literal["USUARIO", "TOKEN", "SISTEMA"]
    area: Literal["CADASTROS", "SLA", "ACESSOS"]
    entidade: str
    registro_id: str
    rotulo: str | None
    acao: Literal["CRIAR", "ALTERAR", "APAGAR"]
    antes: dict | None
    depois: dict | None


class AuditoriaPagina(BaseModel):
    itens: list[AuditoriaItem]
    total: int
    pagina: int
    tamanho: int
