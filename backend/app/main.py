"""Ponto de entrada da API ShoulderDesk.

Rodar:  uv run uvicorn app.main:app --reload --port 8010
Docs:   http://localhost:8010/docs
"""

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app import seed
from app.api import api_router
from app.config import get_settings
from app.db import SessionLocal, engine, get_db
from app.models import Base

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Modo sem banco: cria as tabelas no SQLite e carrega os cadastros iniciais.
    # No SQL Server as tabelas vêm dos scripts em /database — aqui não se cria nada.
    if settings.usa_sqlite:
        Base.metadata.create_all(engine)
        with SessionLocal() as db:
            seed.carregar(db)
    yield


app = FastAPI(title="ShoulderDesk API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(api_router)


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
