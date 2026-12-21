"""Auditoria do sistema: quem alterou cadastros, SLA e acessos, com antes e depois."""

from datetime import datetime

from sqlalchemy import ForeignKey, Index, String, Unicode
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, DataHora, IdLongo, TextoLongo, agora_utc


class AuditoriaLog(Base):
    """Uma alteração. Só se grava e se consulta: nunca é alterada nem apagada pela aplicação."""

    id: Mapped[int] = mapped_column(IdLongo, primary_key=True)
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Usuario.id"))  # None = sistema
    origem: Mapped[str] = mapped_column(String(10))  # USUARIO | TOKEN | SISTEMA
    area: Mapped[str] = mapped_column(String(10))  # CADASTROS | SLA | ACESSOS
    entidade: Mapped[str] = mapped_column(String(50))  # nome da tabela (Sla, Usuario, Grupo...)
    registro_id: Mapped[str] = mapped_column(String(40))  # chave do registro (composta: "1:3")
    rotulo: Mapped[str | None] = mapped_column(Unicode(200))  # nome do registro na hora, para ler o log
    acao: Mapped[str] = mapped_column(String(10))  # CRIAR | ALTERAR | APAGAR
    antes: Mapped[str | None] = mapped_column(TextoLongo)  # JSON, só os campos que mudaram
    depois: Mapped[str | None] = mapped_column(TextoLongo)


# filtros da consulta (por área e por quem alterou), sempre do mais recente para o mais antigo
Index("IX_AuditoriaLog_Area", AuditoriaLog.area, AuditoriaLog.id.desc())
Index("IX_AuditoriaLog_Usuario", AuditoriaLog.usuario_id, AuditoriaLog.id.desc())
