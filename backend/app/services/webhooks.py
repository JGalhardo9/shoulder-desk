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
- O segredo fica **cifrado** no banco (Fernet, chave em ``WEBHOOK_CHAVE_SEGREDO``); sem a chave não
  se cadastra webhook nem se envia.
- Proteção SSRF: o destino não pode resolver para endereço interno (loopback, redes privadas,
  link-local/metadata, IPv6 equivalentes). Conferido no cadastro e a cada envio; o envio conecta
  no IP já conferido (vale contra DNS que muda entre a conferência e a conexão) e não segue redirects.
"""

from __future__ import annotations

import hashlib
import hmac
import http.client
import ipaddress
import json
import logging
import secrets
import socket
import ssl
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import event, select, update
from sqlalchemy.orm import Session

from app.config import get_settings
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


class ErroConfiguracao(Exception):
    """Falta configuração no servidor (ex.: a chave que cifra os segredos)."""


class DestinoProibido(ValueError):
    """A URL aponta (ou resolve) para um endereço que o servidor não pode chamar."""


def _fernet() -> Fernet:
    chave = get_settings().webhook_chave_segredo
    if not chave:
        raise ErroConfiguracao("A chave de cifra dos segredos de webhook não está configurada (WEBHOOK_CHAVE_SEGREDO).")
    try:
        return Fernet(chave.encode())
    except ValueError:
        raise ErroConfiguracao("WEBHOOK_CHAVE_SEGREDO inválida: use uma chave Fernet (veja o README).") from None


def cifrar(segredo: str) -> str:
    return _fernet().encrypt(segredo.encode()).decode()


def decifrar(guardado: str) -> str:
    try:
        return _fernet().decrypt(guardado.encode()).decode()
    except InvalidToken:
        raise ErroConfiguracao("Não foi possível decifrar o segredo do webhook: a chave mudou?") from None


def _resolver(host: str, porta: int) -> list[str]:
    return list({i[4][0] for i in socket.getaddrinfo(host, porta, type=socket.SOCK_STREAM)})


def resolver_destino(url: str) -> tuple[str, int, list[str]]:
    """(host, porta, ips) da URL, recusando qualquer endereço que não seja público."""
    p = urlsplit(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise DestinoProibido("Informe uma URL http(s) válida.")
    porta = p.port or (443 if p.scheme == "https" else 80)
    try:
        ips = _resolver(p.hostname, porta)
    except OSError:
        raise DestinoProibido("Não foi possível resolver o endereço da URL.") from None
    if not ips:
        raise DestinoProibido("Não foi possível resolver o endereço da URL.")
    for ip in ips:
        endereco = ipaddress.ip_address(ip.split("%")[0])
        if endereco.version == 6 and endereco.ipv4_mapped:
            endereco = endereco.ipv4_mapped
        if not endereco.is_global:
            raise DestinoProibido("A URL aponta para um endereço interno, que não é permitido.")
    return p.hostname, porta, ips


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

class _ConexaoFixa(http.client.HTTPConnection):
    """Conecta no IP já conferido, não no que o DNS responder de novo."""

    def __init__(self, host: str, porta: int, ip: str, timeout: int):
        super().__init__(host, porta, timeout=timeout)
        self._ip = ip

    def connect(self) -> None:
        self.sock = socket.create_connection((self._ip, self.port), self.timeout)


class _ConexaoFixaTls(http.client.HTTPSConnection):
    def __init__(self, host: str, porta: int, ip: str, timeout: int):
        super().__init__(host, porta, timeout=timeout, context=ssl.create_default_context())
        self._ip = ip

    def connect(self) -> None:
        sock = socket.create_connection((self._ip, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)  # certificado conferido pelo nome


def _enviar_http(url: str, corpo: bytes, cabecalhos: dict[str, str]) -> int:
    """POST; devolve o status HTTP (3xx não é seguido: conta como falha). Falha de rede levanta exceção."""
    host, porta, ips = resolver_destino(url)
    p = urlsplit(url)
    classe = _ConexaoFixaTls if p.scheme == "https" else _ConexaoFixa
    conexao = classe(host, porta, ips[0], TIMEOUT)
    try:
        conexao.request("POST", (p.path or "/") + (f"?{p.query}" if p.query else ""), body=corpo, headers=cabecalhos)
        return conexao.getresponse().status
    finally:
        conexao.close()


def _tentar(db: Session, e: WebhookEntrega, h: Webhook | None, agora: datetime) -> None:
    e.tentativas += 1
    if h is None or not h.ativo:
        e.situacao, e.erro = "FALHA", "Webhook desativado ou apagado."
        return
    corpo = e.payload.encode()
    ts = int(agora.replace(tzinfo=UTC).timestamp())
    try:
        segredo = decifrar(h.segredo)
    except ErroConfiguracao as ex:
        e.http_status, e.erro = None, str(ex)[:500]
        e.situacao, e.proxima_tentativa_em = "FALHA", None
        return
    cab = {"Content-Type": "application/json", "User-Agent": "ShoulderDesk-Webhook/1",
           "X-ShoulderDesk-Event": e.evento, "X-ShoulderDesk-Delivery": str(e.id),
           "X-ShoulderDesk-Timestamp": str(ts), "X-ShoulderDesk-Signature": assinar(segredo, ts, corpo)}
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


def _processar(db: Session, id_: int, agora: datetime) -> bool:
    """Reserva a entrega (só um servidor consegue) e faz uma tentativa. False se outro pegou antes."""
    e = db.get(WebhookEntrega, id_)
    reservou = db.execute(update(WebhookEntrega).where(
        WebhookEntrega.id == id_, WebhookEntrega.situacao == "PENDENTE",
        WebhookEntrega.proxima_tentativa_em == e.proxima_tentativa_em,
    ).values(proxima_tentativa_em=agora + timedelta(minutes=2))).rowcount  # reserva por 2 min
    db.commit()
    if not reservou:
        return False
    db.refresh(e)
    _tentar(db, e, db.get(Webhook, e.webhook_id), agora)
    db.commit()
    return True


def entregar_pendentes(db: Session, agora: datetime | None = None, limite: int = 50) -> int:
    """Envia o que está na fila e já pode ser tentado. Retorna quantas tentativas fez."""
    agora = agora or agora_utc()
    ids = db.scalars(select(WebhookEntrega.id).where(
        WebhookEntrega.situacao == "PENDENTE", WebhookEntrega.proxima_tentativa_em <= agora,
    ).order_by(WebhookEntrega.id).limit(limite)).all()
    return sum(_processar(db, id_, agora) for id_ in ids)


def entregar_uma(db: Session, e: WebhookEntrega) -> None:
    """Tenta agora só esta entrega (teste e reenvio manual), sem mexer nas outras da fila."""
    _processar(db, e.id, agora_utc())


def reenfileirar(db: Session, e: WebhookEntrega) -> None:
    """Reenvio manual de uma entrega (a falha ou outra qualquer): volta à fila com as tentativas zeradas."""
    e.situacao, e.tentativas, e.erro, e.http_status = "PENDENTE", 0, None, None
    e.proxima_tentativa_em = agora_utc()
    db.commit()
