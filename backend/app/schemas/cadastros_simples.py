"""Contratos (entrada e saída) de app/api/cadastros_simples.py."""

from pydantic import BaseModel, ConfigDict


class CadastroOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    ativo: bool
