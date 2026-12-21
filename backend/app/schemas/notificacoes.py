"""Contratos (entrada e saída) de app/api/notificacoes.py."""

from pydantic import BaseModel

from app.schemas.chamados import DataUTC


class NotificacaoOut(BaseModel):
    id: int
    tipo: str
    texto: str
    chamado_id: int
    chamado_codigo: str
    chamado_assunto: str
    autor_nome: str | None
    criado_em: DataUTC
    lida: bool


class Notificacoes(BaseModel):
    itens: list[NotificacaoOut]
    nao_lidas: int
    nao_vistas: int  # chegaram depois da última vez que a pessoa abriu o sino (a bolinha)


class MarcarLidas(BaseModel):
    ids: list[int] | None = None  # None = todas
    chamado_id: int | None = None  # só as deste chamado (ao abrir o chamado)
