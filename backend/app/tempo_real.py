"""Atualização em tempo real (Server-Sent Events).

Quem está com o ShoulderDesk aberto mantém uma conexão em GET /api/eventos. Quando algo é
gravado no banco (chamado, resposta, anexo, aprovação, notificação...), a central avisa as
conexões interessadas com um evento pequeno, só com ids. A tela então busca de novo o que
mudou pela API normal, que continua conferindo as permissões.

Quem recebe:
- chamado: operadores e administradores, e o solicitante daquele chamado;
- notificação: só a pessoa notificada.

Os eventos saem dos "ganchos" da sessão do SQLAlchemy (depois do commit), então qualquer
caminho que grava (API, verificação de SLA, scripts) avisa sem precisar lembrar disso.

Limite: a central vive na memória do processo. Com mais de um processo da API (vários
workers), cada um só avisa as próprias conexões: nesse caso, rodar um worker só ou trocar a
central por um canal compartilhado (Redis, por exemplo).
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
from dataclasses import dataclass, field

from sqlalchemy import event
from sqlalchemy.orm import Session
from sqlalchemy.orm.util import identity_key

log = logging.getLogger("shoulderdesk.tempo_real")


@dataclass(eq=False)
class Conexao:
    usuario_id: int
    operador: bool
    fila: asyncio.Queue[str]
    loop: asyncio.AbstractEventLoop


@dataclass
class Central:
    conexoes: set[Conexao] = field(default_factory=set)
    trava: threading.Lock = field(default_factory=threading.Lock)

    def conectar(self, usuario_id: int, operador: bool) -> Conexao:
        c = Conexao(usuario_id, operador, asyncio.Queue(maxsize=200), asyncio.get_running_loop())
        with self.trava:
            self.conexoes.add(c)
        return c

    def desconectar(self, c: Conexao) -> None:
        with self.trava:
            self.conexoes.discard(c)

    def publicar(self, evento: dict, para: set[int] | None = None, operadores: bool = False) -> None:
        """Entrega a quem está em `para` e, se operadores=True, também a todo operador.
        Pode ser chamada de qualquer thread (as rotas síncronas rodam fora do loop)."""
        texto = f"data: {json.dumps(evento, ensure_ascii=False)}\n\n"
        with self.trava:
            alvos = [c for c in self.conexoes if (operadores and c.operador) or (para and c.usuario_id in para)]
        for c in alvos:
            try:
                c.loop.call_soon_threadsafe(_entregar, c.fila, texto)
            except RuntimeError:  # loop já fechado (conexão caindo)
                pass


def _entregar(fila: asyncio.Queue[str], texto: str) -> None:
    try:
        fila.put_nowait(texto)
    except asyncio.QueueFull:  # navegador parado: perde eventos, a tela se atualiza ao voltar
        pass


central = Central()


# ---------------------------------------------------------------- ganchos da sessão

_CHAVE = "tempo_real"


def _pendentes(sessao: Session) -> dict:
    return sessao.info.setdefault(_CHAVE, {"chamados": {}, "notificados": set()})


@event.listens_for(Session, "after_flush")
def _anotar(sessao: Session, _contexto) -> None:
    from app.models import Chamado, Notificacao

    p = _pendentes(sessao)
    for obj in (*sessao.new, *sessao.dirty, *sessao.deleted):
        if isinstance(obj, Notificacao):
            if obj.usuario_id is not None:
                p["notificados"].add(obj.usuario_id)
            continue
        if isinstance(obj, Chamado):
            if obj.id is not None:
                p["chamados"][obj.id] = obj.solicitante_id
            continue
        chamado_id = getattr(obj, "chamado_id", None)
        if isinstance(chamado_id, int) and chamado_id not in p["chamados"]:
            # resposta, anexo, aprovação, histórico...: o chamado quase sempre já está carregado
            chamado = sessao.identity_map.get(identity_key(Chamado, chamado_id))
            p["chamados"][chamado_id] = chamado.solicitante_id if chamado is not None else None


@event.listens_for(Session, "after_commit")
def _avisar(sessao: Session) -> None:
    p = sessao.info.pop(_CHAVE, None)
    if not p or not central.conexoes:
        return
    try:
        for chamado_id, solicitante_id in p["chamados"].items():
            central.publicar({"tipo": "chamado", "id": chamado_id},
                             para={solicitante_id} if solicitante_id else None, operadores=True)
        for usuario_id in p["notificados"]:
            central.publicar({"tipo": "notificacao"}, para={usuario_id})
    except Exception:  # avisar nunca pode atrapalhar quem gravou
        log.exception("Falha ao avisar em tempo real")


@event.listens_for(Session, "after_rollback")
def _descartar(sessao: Session) -> None:
    sessao.info.pop(_CHAVE, None)
