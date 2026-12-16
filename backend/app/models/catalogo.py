"""Catálogo de serviços.

O solicitante escolhe o "Assunto" (auto-categoria) e o chamado já nasce
classificado, priorizado e encaminhado ao grupo certo.
"""

from decimal import Decimal

from sqlalchemy import DECIMAL, Boolean, ForeignKey, SmallInteger, String, Unicode
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, CharEnum, TextoLongo, TinyInt
from app.models.classificacao import Categoria, SubCategoria, Tipo, TipoOcorrencia
from app.models.enums import Nivel, TipoCampo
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
    exige_anexo: Mapped[bool] = mapped_column(Boolean, default=False)  # solicitante precisa anexar ao abrir
    valor_padrao_hora: Mapped[Decimal | None] = mapped_column(DECIMAL(10, 2))
    descricao: Mapped[str | None] = mapped_column(TextoLongo)  # orientação exibida ao solicitante
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    grupo: Mapped[Grupo] = relationship()
    tipo_ocorrencia: Mapped[TipoOcorrencia] = relationship()
    categoria: Mapped[Categoria] = relationship()
    sub_categoria: Mapped[SubCategoria | None] = relationship()
    tipo: Mapped[Tipo | None] = relationship()
    catalogos: Mapped[list[Catalogo]] = relationship(secondary="desk.AutoCategoriaCatalogo")
    aprovadores: Mapped[list["AutoCategoriaAprovador"]] = relationship(
        order_by="AutoCategoriaAprovador.ordem", cascade="all, delete-orphan"
    )
    campos: Mapped[list["AutoCategoriaCampoExtra"]] = relationship(
        order_by="AutoCategoriaCampoExtra.ordem", cascade="all, delete-orphan"
    )

    @property
    def campos_ativos(self) -> list["CampoExtra"]:
        """Campos extras do formulário de abertura, na ordem de exibição."""
        return [v.campo for v in self.campos if v.campo.ativo]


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


class CampoExtra(Base):
    """Pergunta a mais no formulário de abertura (ex.: "Nº da nota", "Departamento").

    Um campo pode aparecer em várias auto-categorias (AutoCategoriaCampoExtra).
    """

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(150))
    tipo: Mapped[TipoCampo] = mapped_column(CharEnum(TipoCampo), default=TipoCampo.TEXTO)
    opcoes: Mapped[str | None] = mapped_column(TextoLongo)  # tipo lista: uma opção por linha
    multipla: Mapped[bool] = mapped_column(Boolean, default=False)  # lista: aceita várias opções
    obrigatorio: Mapped[bool] = mapped_column(Boolean, default=False)
    ajuda: Mapped[str | None] = mapped_column(Unicode(300))  # dica exibida ao lado do campo
    mascara: Mapped[str | None] = mapped_column(String(50))  # ex.: 000.000.000-00
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    @property
    def lista_opcoes(self) -> list[str]:
        return [o.strip() for o in (self.opcoes or "").splitlines() if o.strip()]


class AutoCategoriaCampoExtra(Base):
    auto_categoria_id: Mapped[int] = mapped_column(
        ForeignKey("desk.AutoCategoria.id"), primary_key=True, autoincrement=False
    )
    campo_extra_id: Mapped[int] = mapped_column(ForeignKey("desk.CampoExtra.id"), primary_key=True, autoincrement=False)
    ordem: Mapped[int] = mapped_column(SmallInteger, default=0)

    campo: Mapped[CampoExtra] = relationship(lazy="joined")


class FrasePronta(Base):
    """Resposta padrão que o operador insere com um clique. Cada frase é do operador
    que a criou: só ele vê e usa (null = frase antiga, sem dono)."""

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Usuario.id"))
    nome: Mapped[str] = mapped_column(Unicode(150))
    texto: Mapped[str] = mapped_column(TextoLongo)
    auto_categoria_id: Mapped[int | None] = mapped_column(ForeignKey("desk.AutoCategoria.id"))
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)

    usuario: Mapped[Usuario | None] = relationship()
