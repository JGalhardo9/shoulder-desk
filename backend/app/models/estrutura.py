"""Pessoas e estrutura: unidades (lojas), usuários, grupos de atendimento, terceiros."""

from datetime import datetime

from sqlalchemy import Boolean, ForeignKey, SmallInteger, String, Unicode
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, CharEnum, DataHora, agora_utc
from app.models.enums import Perfil


class Unidade(Base):
    """Loja ou escritório (ex.: 072 - Shoulder Leblon)."""

    id: Mapped[int] = mapped_column(primary_key=True)
    codigo: Mapped[str] = mapped_column(String(20), unique=True)
    nome: Mapped[str] = mapped_column(Unicode(150))
    marca: Mapped[str | None] = mapped_column(Unicode(50))
    email: Mapped[str | None] = mapped_column(String(200))
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class Usuario(Base):
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(150))
    email: Mapped[str] = mapped_column(String(200), unique=True)
    perfil: Mapped[Perfil] = mapped_column(CharEnum(Perfil), default=Perfil.SOLICITANTE)
    unidade_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Unidade.id"))
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)

    unidade: Mapped["Unidade | None"] = relationship()
    grupos: Mapped[list["Grupo"]] = relationship(secondary="desk.GrupoOperador", back_populates="operadores")


class Setor(Base):
    """Setor da empresa que atende chamados (TI, Fiscal, RH...). Agrupa as áreas (grupos)
    no "Criar Chamado": o solicitante escolhe o setor, depois a área, depois o assunto."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(100), unique=True)
    descricao: Mapped[str | None] = mapped_column(Unicode(300))  # o que o setor resolve
    icone: Mapped[str | None] = mapped_column(String(30))  # nome de um ícone da tela (ex.: "computador")
    ordem: Mapped[int] = mapped_column(SmallInteger, default=0)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    grupos: Mapped[list["Grupo"]] = relationship(back_populates="setor")


class Grupo(Base):
    """Grupo de atendimento, a "área" que resolve (Sistemas, Engenharia de Dados...)."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(100), unique=True)
    setor_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Setor.id"))
    descricao: Mapped[str | None] = mapped_column(Unicode(300))  # o que a área resolve
    icone: Mapped[str | None] = mapped_column(String(30))  # imagem da equipe (nome de um ícone da tela)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    setor: Mapped[Setor | None] = relationship(back_populates="grupos")

    operadores: Mapped[list["Usuario"]] = relationship(secondary="desk.GrupoOperador", back_populates="grupos")


class GrupoOperador(Base):
    grupo_id: Mapped[int] = mapped_column(ForeignKey("desk.Grupo.id"), primary_key=True, autoincrement=False)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"), primary_key=True, autoincrement=False)


class Terceiro(Base):
    """Fornecedor externo envolvido no atendimento."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(150), unique=True)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)
