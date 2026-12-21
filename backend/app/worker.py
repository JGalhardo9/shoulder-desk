"""Processo de segundo plano (SLA, tarefas agendadas e webhooks), separado da API.

Rodar:  uv run python -m app.worker      (Ctrl+C encerra)
Suba UM só; na API use JOBS_NA_API=false.
"""

import asyncio
import logging
import signal

from app import jobs
from app.logs import configurar_logging

log = logging.getLogger("shoulderdesk.worker")


async def rodar(parar: asyncio.Event) -> None:
    """Roda os loops até o evento ``parar`` ser acionado e então encerra limpo."""
    tarefas = jobs.iniciar()
    log.info("Worker iniciado")
    try:
        await parar.wait()
    finally:
        await jobs.parar(tarefas)
        log.info("Worker encerrado")


async def _principal() -> None:
    parar = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sinal in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sinal, parar.set)
        except NotImplementedError:  # Windows: o loop não aceita; usa signal.signal
            signal.signal(sinal, lambda *_: loop.call_soon_threadsafe(parar.set))
    await rodar(parar)


def main() -> None:
    configurar_logging("worker")
    asyncio.run(_principal())


if __name__ == "__main__":
    main()
