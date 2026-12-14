"""Rotas da API. Tudo fica sob /api."""

from fastapi import APIRouter

from app.api import cadastros_especiais, cadastros_simples, catalogo, chamados, usuarios

api_router = APIRouter(prefix="/api")

for r in [chamados.router, chamados.anexos_router, catalogo.router, usuarios.router,
          *cadastros_simples.routers, *cadastros_especiais.routers]:
    api_router.include_router(r)
