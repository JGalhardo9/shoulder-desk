"""Ponto de entrada da API ShoulderDesk.

Rodar:  uv run uvicorn app.main:app --reload --port 8010
Docs:   http://localhost:8010/docs
"""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app import seed, tempo_real  # noqa: F401  (liga os avisos em tempo real)
from app.api import api_router
from app.auditoria import AuditoriaFalhou
from app.config import get_settings
from app.db import SessionLocal, engine, get_db
from app.models import Base
from app.services import sla as sla_servico, tarefas as tarefas_servico, webhooks as webhooks_servico

log = logging.getLogger("shoulderdesk")

settings = get_settings()


async def _verificar_sla_periodicamente(intervalo: int = 60) -> None:
    """A cada minuto: avisa/marca os SLAs e roda as tarefas agendadas cuja hora chegou."""
    def rodar() -> None:
        for verificar in (sla_servico.verificar_violacoes, tarefas_servico.executar_vencidas):
            try:  # uma falha não impede a outra verificação
                with SessionLocal() as db:
                    verificar(db)
            except Exception:
                log.exception("Falha em %s", verificar.__name__)

    while True:
        await asyncio.to_thread(rodar)
        await asyncio.sleep(intervalo)


async def _entregar_webhooks_periodicamente(intervalo: int = 10) -> None:
    """A cada 10 segundos envia os webhooks da fila (e tenta de novo os que falharam)."""
    def rodar() -> None:
        with SessionLocal() as db:
            webhooks_servico.entregar_pendentes(db)

    while True:
        try:
            await asyncio.to_thread(rodar)
        except Exception:
            log.exception("Falha ao entregar webhooks")
        await asyncio.sleep(intervalo)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Modo sem banco: cria as tabelas no SQLite e carrega os cadastros iniciais.
    # No SQL Server as tabelas vêm dos scripts em /database — aqui não se cria nada.
    if settings.usa_sqlite:
        Base.metadata.create_all(engine)
        with SessionLocal() as db:
            if not seed.carregar(db):
                # bancos criados antes das partes novas
                if seed.garantir_sla(db) | seed.garantir_setores(db) | seed.garantir_icones_grupos(db):
                    db.commit()
    tarefas = [asyncio.create_task(_verificar_sla_periodicamente()),
               asyncio.create_task(_entregar_webhooks_periodicamente())]
    yield
    for t in tarefas:
        t.cancel()


app = FastAPI(title="ShoulderDesk API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(api_router)


@app.exception_handler(AuditoriaFalhou)
def _auditoria_falhou(_request, _erro):
    return JSONResponse(status_code=500, content={
        "detail": "Não foi possível registrar a auditoria; a alteração não foi salva. Tente novamente."})


@app.get("/health", tags=["health"])
def health():
    return {"status": "ok"}


@app.get("/health/db", tags=["health"])
def health_db(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        return JSONResponse(status_code=503, content={"database": "sem conexão"})
    return {"database": "ok", "dialeto": db.get_bind().dialect.name}
