"""Geração do código do chamado no formato MMAA-NNNNNN (ex.: 1226-002351).

A numeração reinicia a cada ano; mês/ano são os do horário de Brasília.
- SQL Server: usa a procedure desk.usp_GerarCodigoChamado (segura com acessos simultâneos).
- SQLite: usa a mesma tabela ChamadoSequencia, dentro da transação da sessão.
"""

from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models import ChamadoSequencia

BRASILIA = ZoneInfo("America/Sao_Paulo")


def formatar(momento: datetime, numero: int) -> str:
    return f"{momento:%m%y}-{numero:06d}"


def gerar_codigo(db: Session, agora: datetime | None = None) -> str:
    if db.get_bind().dialect.name == "mssql":
        return db.execute(
            text("DECLARE @c varchar(15); EXEC desk.usp_GerarCodigoChamado @Codigo = @c OUTPUT; SELECT @c;")
        ).scalar_one()

    agora = agora or datetime.now(BRASILIA)
    seq = db.scalar(select(ChamadoSequencia).where(ChamadoSequencia.ano == agora.year))
    if seq is None:
        seq = ChamadoSequencia(ano=agora.year, ultimo=0)
        db.add(seq)
    seq.ultimo += 1
    db.flush()
    return formatar(agora, seq.ultimo)
