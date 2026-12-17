"""Tarefas agendadas: ação automática por tempo sobre chamados parados.

- Escolhe os chamados que estão no status da tarefa, sem movimentação (``atualizado_em``) há
  ``dias_parado`` dias, no máximo ``limite_por_execucao`` por vez.
- FECHAR: responde ao solicitante e muda para o status de destino (como se o autor da tarefa fizesse).
- LEMBRETE: avisa (sino) os responsáveis; não repete enquanto o chamado não for movimentado.
- Cada chamado tratado ganha uma linha ``TAREFA`` no histórico (feita pelo sistema).
- O job de 1 minuto (``executar_vencidas``) roda as tarefas cuja hora chegou; o administrador
  também pode rodar na hora (``executar``).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import Chamado, TarefaAgendada, TarefaAplicada
from app.models.base import agora_utc
from app.schemas.chamados import InteracaoCriar
from app.services import notificacoes
from app.services.chamados import ENCERRADOS, registrar_interacao, registrar_log

log = logging.getLogger("shoulderdesk")

FECHAR = "FECHAR"
LEMBRETE = "LEMBRETE"
MENSAGEM_FECHAR = "Encerrado automaticamente: ficou {dias} dias sem retorno."
MENSAGEM_LEMBRETE = "Chamado parado há {dias} dias em “{status}”"


@dataclass
class Resultado:
    analisados: int = 0
    tratados: int = 0
    erros: int = 0


def _candidatos(db: Session, t: TarefaAgendada, agora: datetime):
    consulta = select(Chamado).where(
        Chamado.status_id == t.status_id,
        Chamado.atualizado_em <= agora - timedelta(days=t.dias_parado),
    )
    if t.grupo_id is not None:
        consulta = consulta.where(Chamado.grupo_id == t.grupo_id)
    if t.acao == LEMBRETE:  # um lembrete por "parada": só quem ainda não foi lembrado desde a última movimentação
        ja = select(TarefaAplicada.id).where(TarefaAplicada.tarefa_id == t.id,
                                             TarefaAplicada.chamado_id == Chamado.id,
                                             TarefaAplicada.criado_em >= Chamado.atualizado_em)
        consulta = consulta.where(~ja.exists())
    return consulta.order_by(Chamado.atualizado_em, Chamado.id).limit(t.limite_por_execucao)


def _tratar(db: Session, t: TarefaAgendada, chamado: Chamado, agora: datetime) -> None:
    if chamado.status.situacao in ENCERRADOS:
        return
    if t.acao == FECHAR:
        dados = InteracaoCriar(
            texto=t.mensagem or MENSAGEM_FECHAR.format(dias=t.dias_parado),
            status_id=t.status_destino_id, causa_id=t.causa_id)
        registrar_interacao(db, chamado, dados, t.criado_por)  # commit dentro
    else:
        texto = t.mensagem or MENSAGEM_LEMBRETE.format(dias=t.dias_parado, status=chamado.status.nome)
        notificacoes.lembrete(db, chamado, texto)
    registrar_log(db, chamado, None, "TAREFA", tarefa_id=t.id, tarefa=t.nome, tipo=t.acao)
    db.add(TarefaAplicada(tarefa_id=t.id, chamado_id=chamado.id, criado_em=agora_utc()))
    db.commit()


def executar(db: Session, tarefa_id: int, agora: datetime | None = None) -> Resultado:
    """Roda a tarefa agora (respeitando o limite por execução) e guarda o resultado nela."""
    agora = agora or agora_utc()
    t = db.get(TarefaAgendada, tarefa_id)
    resultado = Resultado()
    ultimo_erro = None
    for chamado in db.scalars(_candidatos(db, t, agora)).all():
        resultado.analisados += 1
        try:
            _tratar(db, t, chamado, agora)
            resultado.tratados += 1
        except Exception as erro:  # um chamado com problema não pode parar os outros
            db.rollback()
            resultado.erros += 1
            ultimo_erro = f"Chamado {chamado.codigo}: {getattr(erro, 'detail', None) or erro}"[:500]
            log.warning("Tarefa %s falhou no chamado %s: %s", t.id, chamado.id, erro)
    t = db.get(TarefaAgendada, tarefa_id)
    t.ultima_execucao_em = agora
    t.ultima_quantidade = resultado.tratados
    t.ultimo_erro = ultimo_erro
    t.proxima_execucao_em = agora + timedelta(minutes=t.intervalo_minutos)
    db.commit()
    return resultado


def executar_vencidas(db: Session, agora: datetime | None = None) -> int:
    """Chamado pelo job de 1 minuto: roda as tarefas ativas cuja hora chegou. Retorna quantas rodou."""
    agora = agora or agora_utc()
    ids = db.scalars(select(TarefaAgendada.id).where(
        TarefaAgendada.ativo.is_(True),
        (TarefaAgendada.proxima_execucao_em.is_(None)) | (TarefaAgendada.proxima_execucao_em <= agora))).all()
    rodou = 0
    for id_ in ids:
        # reserva a execução (vários servidores no mesmo banco: só um consegue)
        t = db.get(TarefaAgendada, id_)
        reservou = db.execute(update(TarefaAgendada).where(
            TarefaAgendada.id == id_, TarefaAgendada.proxima_execucao_em == t.proxima_execucao_em,
        ).values(proxima_execucao_em=agora + timedelta(minutes=t.intervalo_minutos))).rowcount
        db.commit()
        if not reservou:
            continue
        try:
            executar(db, id_, agora)
            rodou += 1
        except Exception:
            db.rollback()
            log.exception("Falha na tarefa agendada %s", id_)
    return rodou
