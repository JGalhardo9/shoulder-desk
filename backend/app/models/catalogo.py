"""Catálogo de serviços.

O solicitante escolhe o "Assunto" (auto-categoria) e o chamado já nasce
classificado, priorizado e encaminhado ao grupo certo.
"""

from decimal import Decimal

from sqlalchemy import DECIMAL, Boolean, ForeignKey, Unicode
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TextoLongo, TinyInt
from app.models.classificacao import Categoria, SubCategoria, Tipo, TipoOcorrencia
from app.models.enums import Nivel
from app.models.estrutura import Grupo, Usuario


class Catalogo(Base):
    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(100), unique=True)
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class AutoCategoria(Base):
    id: Mapped[int] = mapped_column(primary_key=True)
    assunto: Mapped[str] = mapped_column(Unicode(300), unique=True)
    grupo_id: Mapped[int] = mapped_column(ForeignKey("desk.Grupo.id"))
    tipo_ocorrencia_id: Mapped[int] = mapped_column(ForeignKey("desk.TipoOcorrencia.id"))
    categoria_id: Mapped[int] = mapped_column(ForeignKey("desk.Categoria.id"))
    sub_categoria_id: Mapped[int | None] = mapped_column(ForeignKey("desk.SubCategoria.id"))
    tipo_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Tipo.id"))
    impacto: Mapped[int] = mapped_column(TinyInt, default=Nivel.BAIXA)
    urgencia: Mapped[int] = mapped_column(TinyInt, default=Nivel.BAIXA)
    exige_aprovacao: Mapped[bool] = mapped_column(Boolean, default=False)
    permite_fcr: Mapped[bool] = mapped_column(Boolean, default=True)
    valor_padrao_hora: Mapped[Decimal | None] = mapped_column(DECIMAL(10, 2))
    descricao: Mapped[str | None] = mapped_column(TextoLongo)  # orientação exibida ao solicitante
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    grupo: Mapped[Grupo] = relationship()
    tipo_ocorrencia: Mapped[TipoOcorrencia] = relationship()
    categoria: Mapped[Categoria] = relationship()
    sub_categoria: Mapped[SubCategoria | None] = relationship()
    tipo: Mapped[Tipo | None] = relationship()
    catalogos: Mapped[list[Catalogo]] = relationship(secondary="desk.AutoCategoriaCatalogo")
    aprovadores: Mapped[list["AutoCategoriaAprovador"]] = relationship(order_by="AutoCategoriaAprovador.ordem")


class AutoCategoriaCatalogo(Base):
    auto_categoria_id: Mapped[int] = mapped_column(
        ForeignKey("desk.AutoCategoria.id"), primary_key=True, autoincrement=False
    )
    catalogo_id: Mapped[int] = mapped_column(ForeignKey("desk.Catalogo.id"), primary_key=True, autoincrement=False)


class AutoCategoriaAprovador(Base):
    """Aprovadores padrão de uma auto-categoria, em ordem."""

    auto_categoria_id: Mapped[int] = mapped_column(
        ForeignKey("desk.AutoCategoria.id"), primary_key=True, autoincrement=False
    )
    usuario_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"), primary_key=True, autoincrement=False)
    ordem: Mapped[int] = mapped_column(TinyInt, default=1)

    usuario: Mapped[Usuario] = relationship()


class FrasePronta(Base):
    """Resposta padrão que o operador insere com um clique."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(150))
    texto: Mapped[str] = mapped_column(TextoLongo)
    auto_categoria_id: Mapped[int | None] = mapped_column(ForeignKey("desk.AutoCategoria.id"))
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)
