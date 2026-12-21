"""Logging da aplicação (API e worker): console + arquivo rotativo, com id por requisição."""

import logging
import re
from contextvars import ContextVar
from logging.handlers import RotatingFileHandler
from pathlib import Path

from app.config import get_settings

id_requisicao: ContextVar[str] = ContextVar("id_requisicao", default="-")

FORMATO = "%(asctime)s %(levelname)s [%(req_id)s] %(name)s: %(message)s"
_ID_VALIDO = re.compile(r"^[A-Za-z0-9._-]{8,64}$")


class _FiltroIdRequisicao(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.req_id = id_requisicao.get()
        return True


def id_valido(valor: str | None) -> bool:
    """Aceita o X-Request-ID do cliente só se for curto e sem caracteres estranhos (evita injeção em log)."""
    return bool(valor and _ID_VALIDO.match(valor))


def configurar_logging(processo: str = "api") -> None:
    """Liga console e arquivo rotativo (``<LOG_DIR>/<processo>.log``). Pode ser chamada mais de uma vez."""
    cfg = get_settings()
    raiz = logging.getLogger("shoulderdesk")
    if any(getattr(h, "_shoulderdesk", False) for h in raiz.handlers):
        return
    raiz.setLevel(cfg.log_nivel.upper())
    pasta = Path(cfg.log_dir)
    pasta.mkdir(parents=True, exist_ok=True)
    handlers: list[logging.Handler] = [
        logging.StreamHandler(),
        RotatingFileHandler(pasta / f"{processo}.log", maxBytes=cfg.log_max_bytes,
                            backupCount=cfg.log_copias, encoding="utf-8"),
    ]
    for h in handlers:
        h.setFormatter(logging.Formatter(FORMATO))
        h.addFilter(_FiltroIdRequisicao())
        h._shoulderdesk = True  # type: ignore[attr-defined]
        raiz.addHandler(h)
