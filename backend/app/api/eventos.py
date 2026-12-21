"""GET /api/eventos: conexão aberta que avisa a tela quando algo muda (ver app/tempo_real.py)."""

import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.usuario_atual import UsuarioAtual
from app.permissoes import eh_operador
from app.db import get_db
from app.tempo_real import central

router = APIRouter(tags=["Tempo real"])

PULSO_SEGUNDOS = 15.0  # mantém a conexão viva em proxies e percebe quem saiu


@router.get("/eventos", summary="Avisos de mudança em tempo real (Server-Sent Events)")
async def eventos(request: Request, usuario: UsuarioAtual, db: Annotated[Session, Depends(get_db)]):
    usuario_id, operador = usuario.id, eh_operador(usuario)
    db.close()  # a conexão fica aberta por horas: não segura o banco

    conexao = central.conectar(usuario_id, operador)

    async def fluxo():
        try:
            yield "retry: 3000\n\n: conectado\n\n"
            while True:
                try:
                    yield await asyncio.wait_for(conexao.fila.get(), timeout=PULSO_SEGUNDOS)
                except TimeoutError:
                    if await request.is_disconnected():
                        break
                    yield ": pulso\n\n"
        finally:
            central.desconectar(conexao)

    return StreamingResponse(
        fluxo(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
