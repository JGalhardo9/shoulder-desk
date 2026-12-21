"""Ponto de entrada da API ShoulderDesk.

Rodar:  uv run uvicorn app.main:app --reload --port 8010
Docs:   http://localhost:8010/docs
"""

import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app import seed, tempo_real  # noqa: F401  (liga os avisos em tempo real)
from app.api import api_router
from app.auditoria import AuditoriaFalhou
from app.config import get_settings
from app import jobs
from app.db import SessionLocal, engine, get_db
from app.models import Base
from app.logs import configurar_logging, id_requisicao, id_valido

log = logging.getLogger("shoulderdesk.requisicao")

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    configurar_logging("api")
    # Modo sem banco: cria as tabelas no SQLite e carrega os cadastros iniciais.
    # No SQL Server as tabelas vêm dos scripts em /database — aqui não se cria nada.
    if settings.usa_sqlite:
        Base.metadata.create_all(engine)
        with SessionLocal() as db:
            if not seed.carregar(db):
                # bancos criados antes das partes novas
                if seed.garantir_sla(db) | seed.garantir_setores(db) | seed.garantir_icones_grupos(db):
                    db.commit()
    tarefas = jobs.iniciar() if settings.jobs_na_api else []
    yield
    await jobs.parar(tarefas)


app = FastAPI(title="ShoulderDesk API", version="0.1.0", lifespan=lifespan)

@app.middleware("http")
async def _id_da_requisicao(request: Request, call_next):
    """Dá um id a cada requisição (X-Request-ID na resposta e em todas as linhas de log dela).

    Registra só método, caminho (sem query string), status e duração: nunca corpo nem cabeçalhos.
    """
    recebido = request.headers.get("x-request-id")
    rid = recebido if id_valido(recebido) else uuid.uuid4().hex[:16]
    token = id_requisicao.set(rid)
    inicio = time.perf_counter()
    status = 500
    try:
        resposta = await call_next(request)
        status = resposta.status_code
        resposta.headers["X-Request-ID"] = rid
        return resposta
    finally:
        log.info("%s %s -> %s (%d ms)", request.method, request.url.path, status,
                 (time.perf_counter() - inicio) * 1000)
        id_requisicao.reset(token)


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
