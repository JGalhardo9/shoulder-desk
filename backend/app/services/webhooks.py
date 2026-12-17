"""Webhooks de saída: avisa sistemas externos quando algo acontece num chamado.

Como funciona:
- Eventos saem do histórico do chamado (``ChamadoLog``) e das respostas públicas: um gancho da
  sessão enfileira uma ``WebhookEntrega`` por webhook inscrito, **na mesma transação** de quem
  gravou (se a gravação desfaz, o evento não existe).
- ``entregar_pendentes`` (chamado por um job a cada poucos segundos) envia um POST JSON.
  Resposta 2xx = enviada. Qualquer outra coisa tenta de novo com espera crescente; esgotadas as
  tentativas a entrega fica como FALHA, com o erro registrado (e pode ser reenviada).
- Assinatura: ``X-ShoulderDesk-Signature: sha256=<hmac>`` onde hmac = HMAC-SHA256(segredo,
  "<X-ShoulderDesk-Timestamp>.<corpo>"). Quem recebe confere e pode recusar timestamp antigo.
- Só ids, código, assunto, status e grupo vão no corpo; textos de respostas não saem.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import secrets
import urllib.error
import urllib.request
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import event, select, update
from sqlalchemy.orm import Session

from app.models import ChamadoLog, Interacao, Webhook, WebhookEntrega
from app.models.base import agora_utc

log = logging.getLogger("shoulderdesk.webhooks")

# ação do histórico do chamado -> evento
EVENTOS_DO_LOG = {
    "CRIADO": "chamado.criado",
    "STATUS": "chamado.status",
    "TRANSFERENCIA": "chamado.transferido",
    "ASSUMIDO": "chamado.assumido",
    "REABERTO": "chamado.reaberto",
    "SLA_VIOLADO": "chamado.sla_violado",
}
EVENTOS = [*EVENTOS_DO_LOG.values(), "chamado.resposta"]

MAX_TENTATIVAS = 5
ESPERAS_MIN = [1, 5, 15, 60]  # depois da 1ª, 2ª, 3ª e 4ª falha
TIMEOUT = 10


def novo_segredo() -> str:
    return "whsec_" + secrets.token_urlsafe(32)


def assinar(segredo: str, timestamp: int, corpo: bytes) -> str:
    return "sha256=" + hmac.new(segredo.encode(), f"{timestamp}.".encode() + corpo, hashlib.sha256).hexdigest()


# ---------------------------------------------------------------------------
# Enfileirar (gancho da sessão)
# ---------------------------------------------------------------------------

def _dados_chamado(c) -> dict:
    def nome(rel):
        try:
            return getattr(getattr(c, rel), "nome", None)
        except Exception:  # relação que não carrega: manda só os ids
            return None
    return {"id": c.id, "codigo": c.codigo, "assunto": c.assunto, "status": nome("status"), "grupo": nome("grupo"),
            "grupo_id": c.grupo_id, "operador_id": c.operador_id, "solicitante_id": c.solicitante_id}


def _eventos_da_sessao(sessao: Session):
    for obj in sessao.new:
        if isinstance(obj, ChamadoLog) and obj.acao in EVENTOS_DO_LOG and obj.chamado is not None:
            detalhe = json.loads(obj.detalhe) if obj.detalhe else {}
            detalhe.pop("codigo", None)
            yield EVENTOS_DO_LOG[obj.acao], obj.chamado, detalhe
        elif isinstance(obj, Interacao) and obj.texto and obj.publica and obj.chamado is not None:
            yield "chamado.resposta", obj.chamado, {"autor_id": obj.autor_id}


@event.listens_for(Session, "after_flush")
def _enfileirar(sessao: Session, _contexto) -> None:
    try:
        eventos = list(_eventos_da_sessao(sessao))
        if not eventos:
            return
        hooks = sessao.scalars(select(Webhook).where(Webhook.ativo.is_(True))).all()
        if not hooks:
            return
        agora = agora_utc()
        for evento, chamado, detalhe in eventos:
            corpo = json.dumps({"id": uuid.uuid4().hex, "evento": evento, "ocorrido_em": agora.isoformat() + "Z",
                                "chamado": _dados_chamado(chamado), "detalhe": detalhe},
                               ensure_ascii=False, default=str)
            for h in hooks:
                if evento in h.eventos.split(","):
                    sessao.add(WebhookEntrega(webhook_id=h.id, evento=evento, payload=corpo,
                                              proxima_tentativa_em=agora))
    except Exception:  # enfileirar nunca pode atrapalhar quem gravou
        log.exception("Falha ao enfileirar webhook")


# ---------------------------------------------------------------------------
# Entregar
# ---------------------------------------------------------------------------

def _enviar_http(url: str, corpo: bytes, cabecalhos: dict[str, str]) -> int:
    """POST; devolve o status HTTP. Falha de rede levanta exceção."""
    req = urllib.request.Request(url, data=corpo, headers=cabecalhos, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:  # noqa: S310 (só http/https, validado no cadastro)
            return resp.status
    except urllib.error.HTTPError as erro:
        return erro.code


def _tentar(db: Session, e: WebhookEntrega, h: Webhook | None, agora: datetime) -> None:
    e.tentativas += 1
    if h is None or not h.ativo:
        e.situacao, e.erro = "FALHA", "Webhook desativado ou apagado."
        return
    corpo = e.payload.encode()
    ts = int(agora.replace(tzinfo=UTC).timestamp())
    cab = {"Content-Type": "application/json", "User-Agent": "ShoulderDesk-Webhook/1",
           "X-ShoulderDesk-Event": e.evento, "X-ShoulderDesk-Delivery": str(e.id),
           "X-ShoulderDesk-Timestamp": str(ts), "X-ShoulderDesk-Signature": assinar(h.segredo, ts, corpo)}
    try:
        e.http_status = _enviar_http(h.url, corpo, cab)
        erro = None if 200 <= e.http_status < 300 else f"O destino respondeu HTTP {e.http_status}."
    except Exception as ex:
        e.http_status, erro = None, f"{type(ex).__name__}: {ex}"[:500]
    if erro is None:
        e.situacao, e.erro, e.enviada_em, e.proxima_tentativa_em = "ENVIADA", None, agora, None
    else:
        e.erro = erro
        if e.tentativas >= MAX_TENTATIVAS:
            e.situacao, e.proxima_tentativa_em = "FALHA", None
        else:
            e.proxima_tentativa_em = agora + timedelta(minutes=ESPERAS_MIN[min(e.tentativas, len(ESPERAS_MIN)) - 1])


def entregar_pendentes(db: Session, agora: datetime | None = None, limite: int = 50) -> int:
    """Envia o que está na fila e já pode ser tentado. Retorna quantas tentativas fez."""
    agora = agora or agora_utc()
    ids = db.scalars(select(WebhookEntrega.id).where(
        WebhookEntrega.situacao == "PENDENTE", WebhookEntrega.proxima_tentativa_em <= agora,
    ).order_by(WebhookEntrega.id).limit(limite)).all()
    feitas = 0
    for id_ in ids:
        e = db.get(WebhookEntrega, id_)
        # reserva por 2 min (mais de um servidor no mesmo banco: só um consegue)
        reservou = db.execute(update(WebhookEntrega).where(
            WebhookEntrega.id == id_, WebhookEntrega.situacao == "PENDENTE",
            WebhookEntrega.proxima_tentativa_em == e.proxima_tentativa_em,
        ).values(proxima_tentativa_em=agora + timedelta(minutes=2))).rowcount
        db.commit()
        if not reservou:
            continue
        db.refresh(e)
        _tentar(db, e, db.get(Webhook, e.webhook_id), agora)
        db.commit()
        feitas += 1
    return feitas


def reenfileirar(db: Session, e: WebhookEntrega) -> None:
    """Reenvio manual de uma entrega (a falha ou outra qualquer): volta à fila com as tentativas zeradas."""
    e.situacao, e.tentativas, e.erro, e.http_status = "PENDENTE", 0, None, None
    e.proxima_tentativa_em = agora_utc()
    db.commit()
