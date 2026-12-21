"""SLA do chamado: um prazo só, da abertura até a solução.

Como funciona:
- Os prazos vêm do cadastro ``Sla`` da prioridade do chamado, em **minutos úteis**:
  só contam dentro do expediente (``Expediente``, horário de Brasília) e fora dos feriados.
  Sem expediente cadastrado, conta o tempo corrido (24 x 7).
- Prazo = criação + minutos do SLA + minutos úteis em que o chamado ficou pausado.
- Pausa: status de situação "Pausado" (aguardando cliente, terceiro...). O chamado
  encerrado também fica "pausado": se for reaberto, o tempo fechado não conta.
- Cumprido ao finalizar o chamado.
- Violação: marcada ao finalizar depois do prazo, ou pela verificação periódica
  (``verificar_violacoes``) quando o prazo passa com o chamado aberto.
- Escalonamento: a mesma verificação avisa (sino) os responsáveis ``AVISO_MINUTOS`` antes de
  vencer e de novo ao vencer; ``sla_avisado`` evita repetir o primeiro aviso.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.codigo_chamado import BRASILIA
from app.models import Chamado, Expediente, Feriado, Sla, SituacaoStatus
from app.models.base import agora_utc

RISCO = 0.2  # "em risco" quando resta 20% do prazo ou menos
AVISO_MINUTOS = 15  # aviso no sino quando faltam 15 min (ou menos) para vencer
_MAX_DIAS = 3660  # proteção: calendário sem nenhum dia útil


# ---------------------------------------------------------------------------
# Calendário útil
# ---------------------------------------------------------------------------

def _local(utc: datetime) -> datetime:
    return utc.replace(tzinfo=UTC).astimezone(BRASILIA).replace(tzinfo=None)


def _utc(local: datetime) -> datetime:
    return local.replace(tzinfo=BRASILIA).astimezone(UTC).replace(tzinfo=None, microsecond=0)


@dataclass(frozen=True)
class Calendario:
    expediente: dict[int, tuple[int, int]]  # dia da semana (0 = segunda) -> (início, fim) em minutos
    feriados: frozenset[date] = frozenset()

    @property
    def corrido(self) -> bool:
        """Sem expediente cadastrado: tempo corrido."""
        return not self.expediente

    def janela(self, dia: date) -> tuple[datetime, datetime] | None:
        """Início e fim do expediente no dia (hora local), ou None se não há expediente."""
        if dia in self.feriados:
            return None
        horario = self.expediente.get(dia.weekday())
        if not horario or horario[1] <= horario[0]:
            return None
        base = datetime(dia.year, dia.month, dia.day)
        return base + timedelta(minutes=horario[0]), base + timedelta(minutes=horario[1])

    def somar(self, inicio_utc: datetime, minutos: int) -> datetime:
        """Momento (UTC) em que se completam ``minutos`` úteis a partir de ``inicio_utc``."""
        if self.corrido:
            return inicio_utc + timedelta(minutes=minutos)
        t = _local(inicio_utc)
        restante = timedelta(minutes=max(minutos, 0))
        for _ in range(_MAX_DIAS):
            j = self.janela(t.date())
            if j:
                abre, fecha = j
                t = max(t, abre)
                if t < fecha:
                    if restante <= fecha - t:
                        return _utc(t + restante)
                    restante -= fecha - t
            t = datetime.combine(t.date() + timedelta(days=1), datetime.min.time())
        return inicio_utc + timedelta(minutes=minutos)  # sem dias úteis: corrido

    def entre(self, a_utc: datetime, b_utc: datetime) -> int:
        """Minutos úteis entre dois momentos (0 se b <= a)."""
        if b_utc <= a_utc:
            return 0
        if self.corrido:
            return int((b_utc - a_utc).total_seconds() // 60)
        a, b = _local(a_utc), _local(b_utc)
        total = timedelta()
        dia = a.date()
        while dia <= b.date():
            j = self.janela(dia)
            if j:
                ini, fim = max(j[0], a), min(j[1], b)
                if fim > ini:
                    total += fim - ini
            dia += timedelta(days=1)
        return int(total.total_seconds() // 60)


def carregar_calendario(db: Session) -> Calendario:
    expediente = {e.dia_semana: (e.inicio, e.fim) for e in db.scalars(select(Expediente))}
    feriados = frozenset(db.scalars(select(Feriado.data)))
    return Calendario(expediente, feriados)


# ---------------------------------------------------------------------------
# Regras do chamado
# ---------------------------------------------------------------------------

def sla_da_prioridade(db: Session, prioridade_id: int) -> Sla | None:
    return db.scalar(select(Sla).where(Sla.prioridade_id == prioridade_id, Sla.ativo.is_(True)).order_by(Sla.id))


def _pausa_ate(chamado: Chamado, agora: datetime, cal: Calendario) -> int:
    """Minutos úteis pausados, contando a pausa em andamento até ``agora``."""
    atual = cal.entre(chamado.sla_pausado_em, agora) if chamado.sla_pausado_em else 0
    return (chamado.sla_minutos_pausado or 0) + atual


def recalcular_prazo(chamado: Chamado, cal: Calendario) -> None:
    """Prazo = criação + minutos do SLA + minutos úteis pausados. Chamado resolvido mantém o prazo."""
    sla = chamado.sla
    if sla is None:
        chamado.sla_expira_em = None
        return
    if chamado.resolvido_em is None:
        chamado.sla_expira_em = cal.somar(chamado.criado_em, sla.minutos + (chamado.sla_minutos_pausado or 0))
        chamado.sla_avisado = False  # prazo novo: o aviso de "vence em breve" vale de novo


def iniciar(db: Session, chamado: Chamado, cal: Calendario | None = None) -> None:
    """Ao abrir o chamado."""
    chamado.criado_em = chamado.criado_em or agora_utc()
    chamado.sla = sla_da_prioridade(db, chamado.prioridade_id)
    chamado.sla_minutos_pausado = 0
    recalcular_prazo(chamado, cal or carregar_calendario(db))


def trocar_prioridade(db: Session, chamado: Chamado, agora: datetime, cal: Calendario | None = None) -> None:
    """Prioridade mudou: novo SLA, prazo refeito desde a criação."""
    cal = cal or carregar_calendario(db)
    chamado.sla = sla_da_prioridade(db, chamado.prioridade_id)
    if chamado.sla_pausado_em is None:
        recalcular_prazo(chamado, cal)


def mudou_status(db: Session, chamado: Chamado, de: SituacaoStatus, para: SituacaoStatus, agora: datetime) -> None:
    """Pausa, retoma ou encerra a contagem conforme a situação do novo status."""
    if de == para:
        return
    cal = carregar_calendario(db)
    if para == SituacaoStatus.ABERTO:
        _retomar(chamado, agora, cal)
    elif para == SituacaoStatus.PAUSADO:
        if de == SituacaoStatus.ABERTO:
            chamado.sla_pausado_em = agora
        chamado.sla_expira_em = None  # enquanto pausado não há prazo: depende de quando a pausa acabar
    else:  # finalizado ou cancelado
        _encerrar(chamado, agora, finalizado=para == SituacaoStatus.FINALIZADO)


def _retomar(chamado: Chamado, agora: datetime, cal: Calendario) -> None:
    if chamado.sla_pausado_em is not None:
        chamado.sla_minutos_pausado = _pausa_ate(chamado, agora, cal)
        chamado.sla_pausado_em = None
    recalcular_prazo(chamado, cal)


def _encerrar(chamado: Chamado, agora: datetime, finalizado: bool) -> None:
    if chamado.sla_pausado_em is None:
        if finalizado and chamado.sla_expira_em and agora > chamado.sla_expira_em:
            chamado.sla_violado = True
        chamado.sla_pausado_em = agora  # se reabrir, o tempo fechado não conta


def _abertos_com_prazo():
    return select(Chamado).where(
        Chamado.resolvido_em.is_(None),
        Chamado.cancelado_em.is_(None),
        Chamado.sla_pausado_em.is_(None),
        Chamado.sla_violado.is_(False),
    )


def _reservar(db: Session, chamado_id: int, **marcas) -> bool:
    """Marca o chamado de forma atômica (UPDATE condicional). Só quem muda a linha (rowcount 1) avisa.

    Com mais de um processo verificando ao mesmo tempo, o segundo encontra a marca já posta e não repete
    a notificação nem o log. Cada reserva é confirmada na hora para soltar a linha.
    """
    campo = next(iter(marcas))  # a marca que decide quem ganhou (sla_avisado ou sla_violado)
    r = db.execute(
        update(Chamado)
        .where(
            Chamado.id == chamado_id,
            getattr(Chamado, campo).is_(False),
            Chamado.resolvido_em.is_(None),
            Chamado.cancelado_em.is_(None),
            Chamado.sla_pausado_em.is_(None),
            Chamado.sla_violado.is_(False),
        )
        .values(**marcas)
        .execution_options(synchronize_session=False)
    )
    return r.rowcount == 1


def verificar_violacoes(db: Session, agora: datetime | None = None) -> int:
    """Avisa os que estão perto de vencer e marca os que venceram. Retorna quantos marcou como vencidos."""
    from app.services import notificacoes
    from app.services.chamados import registrar_log  # evita import circular

    agora = agora or agora_utc()
    perto = db.scalars(
        _abertos_com_prazo().where(
            Chamado.sla_avisado.is_(False),
            Chamado.sla_expira_em >= agora,
            Chamado.sla_expira_em <= agora + timedelta(minutes=AVISO_MINUTOS),
        )
    ).all()
    for c in perto:
        if not _reservar(db, c.id, sla_avisado=True):
            continue
        notificacoes.sla_perto_de_vencer(db, c, max(1, -(-int((c.sla_expira_em - agora).total_seconds()) // 60)))
        db.commit()

    vencidos = db.scalars(_abertos_com_prazo().where(Chamado.sla_expira_em < agora)).all()
    marcados = 0
    for c in vencidos:
        if not _reservar(db, c.id, sla_violado=True, sla_avisado=True):
            continue
        registrar_log(db, c, None, "SLA_VIOLADO", prazo=c.sla_expira_em)
        notificacoes.sla_vencido(db, c)
        db.commit()
        marcados += 1
    return marcados


# ---------------------------------------------------------------------------
# Resumo para as telas
# ---------------------------------------------------------------------------

def resumo(chamado: Chamado, agora: datetime, cal: Calendario) -> dict | None:
    """Situação do prazo para mostrar (restante, em risco, atrasado...)."""
    sla = chamado.sla
    if sla is None:
        return None
    encerrado = chamado.resolvido_em is not None or chamado.cancelado_em is not None
    pausado = chamado.sla_pausado_em is not None and not encerrado
    consumido = cal.entre(chamado.criado_em, chamado.sla_pausado_em or agora) - (chamado.sla_minutos_pausado or 0)
    restante = None
    if chamado.resolvido_em is not None:
        situacao = "violado" if chamado.sla_violado else "cumprido"
    elif chamado.cancelado_em is not None:
        situacao = "cancelado"
    else:
        restante = sla.minutos - consumido
        if pausado:
            situacao = "pausado"
        elif restante < 0 or chamado.sla_violado:
            situacao = "atrasado"
        elif restante <= sla.minutos * RISCO:
            situacao = "em_risco"
        else:
            situacao = "no_prazo"
    return {"nome": sla.nome, "minutos": sla.minutos, "prazo": chamado.sla_expira_em,
            "cumprido_em": chamado.resolvido_em, "restante_minutos": restante, "pausado": pausado,
            "violado": chamado.sla_violado, "situacao": situacao}
