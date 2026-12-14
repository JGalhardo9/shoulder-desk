"""Conexão com o banco.

No SQL Server as tabelas ficam no schema "desk" (criado pelos scripts em /database).
No modo sem banco (SQLite) não existe schema, então "desk" é traduzido para o padrão.
"""

from collections.abc import Iterator

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import get_settings

SCHEMA = "desk"


def criar_engine(url: str, echo: bool = False) -> Engine:
    if url.startswith("sqlite"):
        memoria = url in ("sqlite://", "sqlite:///:memory:")
        engine = create_engine(
            url,
            echo=echo,
            connect_args={"check_same_thread": False},
            # banco em memória: uma conexão só, senão cada conexão vê um banco vazio
            poolclass=StaticPool if memoria else None,
            execution_options={"schema_translate_map": {SCHEMA: None}},
        )

        @event.listens_for(engine, "connect")
        def _ativar_fk(dbapi_conn, _):
            # SQLite só respeita chaves estrangeiras se pedir
            dbapi_conn.execute("PRAGMA foreign_keys = ON")

        return engine

    return create_engine(url, echo=echo, pool_pre_ping=True)


_settings = get_settings()
engine = criar_engine(_settings.database_url, _settings.database_echo)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """Dependência do FastAPI: uma sessão por requisição."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
