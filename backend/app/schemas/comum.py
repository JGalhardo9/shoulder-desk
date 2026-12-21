"""Tipos reutilizados pelos schemas."""

from typing import Annotated

from pydantic import StringConstraints


def Texto(maximo: int | None = None, minimo: int = 1):
    """Tipo de texto obrigatório: tira espaços das pontas e valida o tamanho."""
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=minimo, max_length=maximo)]
