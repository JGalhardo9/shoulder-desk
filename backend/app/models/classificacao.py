"""Cadastros usados para classificar e priorizar chamados."""

from datetime import date

from sqlalchemy import Boolean, ForeignKey, Integer, SmallInteger, String, Unicode, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import SCHEMA
from app.models.base import Base, CharEnum, SoData, TinyInt
from app.models.enums import SituacaoStatus


class Categoria(Base):
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(100), unique=True)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    sub_categorias: Mapped[list["SubCategoria"]] = relationship(back_populates="categoria")


class SubCategoria(Base):
    __table_args__ = (UniqueConstraint("categoria_id", "nome"), {"schema": SCHEMA})

    id: Mapped[int] = mapped_column(primary_key=True)
    categoria_id: Mapped[int] = mapped_column(ForeignKey("desk.Categoria.id"))
    nome: Mapped[str] = mapped_column(Unicode(100))
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    categoria: Mapped["Categoria"] = relationship(back_populates="sub_categorias")


class Tipo(Base):
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(100), unique=True)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class Canal(Base):
    """Canal de entrada ("Solicitações" no Desk): Portal, Email, WhatsApp..."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(50), unique=True)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class TipoOcorrencia(Base):
    """Requisição de Serviço, Incidente, Problema..."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(50), unique=True)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class FormaAtendimento(Base):
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(50), unique=True)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class Causa(Base):
    """Causa informada ao resolver o chamado."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(100), unique=True)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class Status(Base):
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(50), unique=True)
    situacao: Mapped[SituacaoStatus] = mapped_column(CharEnum(SituacaoStatus))
    inicial: Mapped[bool] = mapped_column(Boolean, default=False)  # status em que o chamado nasce
    frase_padrao: Mapped[str | None] = mapped_column(Unicode(500))
    icone: Mapped[str | None] = mapped_column(String(50))
    cor: Mapped[str | None] = mapped_column(String(7))
    ordem: Mapped[int] = mapped_column(Integer, default=0)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    @property
    def pausa_sla(self) -> bool:
        return self.situacao == SituacaoStatus.PAUSADO

    @property
    def encerra(self) -> bool:
        return self.situacao in (SituacaoStatus.FINALIZADO, SituacaoStatus.CANCELADO)


class Prioridade(Base):
    """1 = Crítica ... 5 = Planejada."""

    id: Mapped[int] = mapped_column(TinyInt, primary_key=True, autoincrement=False)
    nome: Mapped[str] = mapped_column(Unicode(30))
    cor: Mapped[str | None] = mapped_column(String(7))


class MatrizPrioridade(Base):
    """Matriz ITIL: Impacto x Urgência -> Prioridade."""

    impacto: Mapped[int] = mapped_column(TinyInt, primary_key=True, autoincrement=False)
    urgencia: Mapped[int] = mapped_column(TinyInt, primary_key=True, autoincrement=False)
    prioridade_id: Mapped[int] = mapped_column(TinyInt, ForeignKey("desk.Prioridade.id"))

    prioridade: Mapped["Prioridade"] = relationship()


class Sla(Base):
    """Prazo do chamado por prioridade, em minutos úteis."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(100))
    prioridade_id: Mapped[int] = mapped_column(TinyInt, ForeignKey("desk.Prioridade.id"))
    minutos: Mapped[int] = mapped_column(Integer)  # prazo do chamado inteiro (abertura -> solução)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    prioridade: Mapped["Prioridade"] = relationship()


class Expediente(Base):
    """Horário de atendimento de cada dia da semana (horário de Brasília).
    O SLA só corre dentro dele. Dia sem linha = sem expediente."""

    dia_semana: Mapped[int] = mapped_column(TinyInt, primary_key=True, autoincrement=False)  # 0 = segunda ... 6 = domingo
    inicio: Mapped[int] = mapped_column(SmallInteger)  # minutos desde 00:00 (480 = 08:00)
    fim: Mapped[int] = mapped_column(SmallInteger)


class Feriado(Base):
    """Dia sem expediente: o SLA não corre."""

    id: Mapped[int] = mapped_column(primary_key=True)
    data: Mapped[date] = mapped_column(SoData, unique=True)
    nome: Mapped[str] = mapped_column(Unicode(100))
