"""Base dos modelos e tipos de coluna compatíveis com SQL Server e SQLite.

Convenções:
- Atributos Python em snake_case; a coluna no banco recebe o nome em PascalCase
  automaticamente (ex.: ``sla_expira_em`` -> ``SlaExpiraEm``), igual aos scripts SQL.
- Tabela = nome da classe, no schema ``desk``.
- Datas em UTC, sem fuso (datetime2(0) no SQL Server).
"""

import enum
from datetime import UTC, datetime

from sqlalchemy import CHAR, BigInteger, Date, DateTime, Integer, LargeBinary, SmallInteger, TypeDecorator, Unicode
from sqlalchemy.dialects import mssql
from sqlalchemy.orm import DeclarativeBase, MappedColumn, declared_attr

from app.db import SCHEMA

# ---------------------------------------------------------------------------
# Tipos de coluna
# ---------------------------------------------------------------------------

DataHora = DateTime().with_variant(mssql.DATETIME2(0), "mssql")
# só a data (sem a variante, o dialeto gera DATETIME para servidores antigos)
SoData = Date().with_variant(mssql.DATE(), "mssql")
TinyInt = SmallInteger().with_variant(mssql.TINYINT(), "mssql")
# SQLite só faz autoincremento em INTEGER
IdLongo = BigInteger().with_variant(Integer(), "sqlite")
RowVersion = LargeBinary().with_variant(mssql.ROWVERSION(), "mssql")
# Texto sem limite: NVARCHAR(max) no SQL Server (UnicodeText geraria NTEXT, que é obsoleto)
TextoLongo = Unicode()


class CharEnum(TypeDecorator):
    """Grava um enum de letras ('S', 'O'...) numa coluna char(1)."""

    impl = CHAR(1)
    cache_ok = True

    def __init__(self, enum_cls: type[enum.Enum]):
        super().__init__()
        self.enum_cls = enum_cls

    def process_bind_param(self, value, dialect):
        return None if value is None else self.enum_cls(value).value

    def process_result_value(self, value, dialect):
        return None if value is None else self.enum_cls(value)


def agora_utc() -> datetime:
    """Data/hora atual em UTC, sem fuso (é como o banco guarda)."""
    return datetime.now(UTC).replace(tzinfo=None, microsecond=0)


def _pascal(nome: str) -> str:
    return "".join(parte[:1].upper() + parte[1:] for parte in nome.split("_"))


# ---------------------------------------------------------------------------
# Base
# ---------------------------------------------------------------------------


class Base(DeclarativeBase):
    @declared_attr.directive
    def __tablename__(cls) -> str:
        return cls.__name__

    __table_args__ = {"schema": SCHEMA}

    def __init_subclass__(cls, **kwargs):
        # Dá nome PascalCase às colunas que não tiverem nome explícito
        for atributo, valor in list(vars(cls).items()):
            if isinstance(valor, MappedColumn) and valor.column.name is None:
                valor.column.name = _pascal(atributo)
        super().__init_subclass__(**kwargs)

    def __repr__(self) -> str:
        chave = getattr(self, "id", None)
        nome = getattr(self, "nome", None) or getattr(self, "codigo", None) or ""
        return f"<{type(self).__name__} {chave} {nome}>".rstrip()
