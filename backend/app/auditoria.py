"""Auditoria do sistema: quem alterou cadastros, SLA e acessos, quando, o que era e o que ficou.

Os registros saem de um gancho da sessão do SQLAlchemy (depois do flush), então qualquer caminho
que grava (API, scripts) é auditado sem precisar lembrar disso, e a linha de auditoria entra na
**mesma transação** da alteração: se a alteração desfaz, o registro some junto.

Quem fez: a requisição identifica a pessoa em ``sessao.info["auditoria"]`` (ver usuario_atual);
sem isso (carga inicial, jobs, primeiro login pelo Okta) fica como SISTEMA.

O que entra: cadastros (categorias, status, grupos, setores, catálogo...), SLA (prazos,
expediente, feriados) e acessos (usuários, equipes, tokens de API, webhooks, tarefas agendadas).
Chamados e seus movimentos têm o histórico próprio. Só aparecem os campos que mudaram.
Segredos (segredo do webhook, hash do token) nunca vão para o registro, só "(alterado)".

Se não der para gravar o registro, a operação inteira falha e é desfeita (``AuditoriaFalhou``):
nenhuma alteração auditável fica salva sem registro.

Limite: alterações em lote por SQL direto (sem passar pelo ORM) não são vistas.
"""

from __future__ import annotations

import enum
import json
import logging
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import event, inspect
from sqlalchemy.orm import Session

from app.models import (
    ApiToken,
    AuditoriaLog,
    AutoCategoria,
    AutoCategoriaAprovador,
    AutoCategoriaCampoExtra,
    AutoCategoriaCatalogo,
    CampoExtra,
    Canal,
    Catalogo,
    Categoria,
    Causa,
    Expediente,
    Feriado,
    FormaAtendimento,
    Grupo,
    MatrizPrioridade,
    Prioridade,
    Setor,
    Sla,
    Status,
    SubCategoria,
    Tag,
    TarefaAgendada,
    Terceiro,
    Tipo,
    TipoOcorrencia,
    Unidade,
    Usuario,
    VisaoSalva,
    Webhook,
)

log = logging.getLogger("shoulderdesk.auditoria")

SEGREDOS = {"segredo", "token_hash"}
_CHAVE = "auditoria"
SEM_AUDITORIA = "sem_auditoria"  # sessao.info[SEM_AUDITORIA] = True liga o silêncio (carga inicial)


class AuditoriaFalhou(RuntimeError):
    """Não foi possível registrar a auditoria; a alteração não pode ser salva."""


@dataclass(frozen=True)
class Regra:
    area: str
    ignorar: frozenset[str] = frozenset()  # colunas que mudam sozinhas (ruído)
    colecoes: tuple[str, ...] = ()  # relações N:N guardadas só em tabela de ligação
    quando: Callable[[object], bool] | None = None  # audita só os registros que passam (ex.: visão compartilhada)


def _r(area: str, ignorar: tuple[str, ...] = (), colecoes: tuple[str, ...] = (), quando=None) -> Regra:
    return Regra(area, frozenset(ignorar), colecoes, quando)


REGRAS: dict[type, Regra] = {
    **{m: _r("CADASTROS") for m in (
        Categoria, SubCategoria, Tipo, Canal, TipoOcorrencia, FormaAtendimento, Causa, Terceiro, Catalogo,
        Status, Unidade, Prioridade, MatrizPrioridade, CampoExtra, AutoCategoria, AutoCategoriaAprovador,
        AutoCategoriaCampoExtra, AutoCategoriaCatalogo, Setor, Grupo, Tag)},
    Sla: _r("SLA"),
    Expediente: _r("SLA"),
    Feriado: _r("SLA"),
    Usuario: _r("ACESSOS", colecoes=("grupos",)),
    ApiToken: _r("ACESSOS", ignorar=("ultimo_uso_em",)),
    Webhook: _r("ACESSOS"),
    VisaoSalva: _r("CADASTROS", quando=lambda v: v.usuario_id is None),  # só as compartilhadas; a pessoal é do dono
    TarefaAgendada: _r("ACESSOS", ignorar=("proxima_execucao_em", "ultima_execucao_em", "ultima_quantidade",
                                           "ultimo_erro", "executando_ate")),
}


def _valor(v):
    if isinstance(v, enum.Enum):
        return v.value
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, Decimal):
        return str(v)
    return v


_CREDENCIAL_URL = re.compile(r"(?<=//)[^/@\s]*@")


def _campo(chave: str, v):
    if chave in SEGREDOS and v is not None:
        return "(alterado)"
    if chave == "url" and isinstance(v, str):
        return _CREDENCIAL_URL.sub("***@", v)  # user:senha@host -> ***@host
    return _valor(v)


def _rotulo(obj) -> str | None:
    for atributo in ("nome", "descricao", "email"):
        v = getattr(obj, atributo, None)
        if isinstance(v, str) and v:
            return v[:200]
    return None


def _nomes(objs) -> list[str]:
    return sorted(str(getattr(o, "nome", None) or getattr(o, "id", "?")) for o in objs)


def _regra(obj) -> Regra | None:
    regra = REGRAS.get(type(obj))
    return regra if regra and (regra.quando is None or regra.quando(obj)) else None


def _linhas(sessao: Session):
    """(obj, regra, acao, antes, depois) de tudo que esta gravação mudou."""
    for obj in sessao.new:
        regra = _regra(obj)
        if regra:
            colunas = inspect(type(obj)).column_attrs
            depois = {c.key: _campo(c.key, getattr(obj, c.key)) for c in colunas
                      if c.key not in regra.ignorar and getattr(obj, c.key) is not None}
            yield obj, regra, "CRIAR", None, depois
    for obj in sessao.deleted:
        regra = _regra(obj)
        if regra:
            antes = {c.key: _campo(c.key, getattr(obj, c.key)) for c in inspect(type(obj)).column_attrs
                     if c.key not in regra.ignorar and getattr(obj, c.key) is not None}
            yield obj, regra, "APAGAR", antes, None
    for obj in sessao.dirty:
        regra = _regra(obj)
        if not regra:
            continue
        estado = inspect(obj)
        antes, depois = {}, {}
        for c in estado.mapper.column_attrs:
            if c.key in regra.ignorar:
                continue
            h = estado.attrs[c.key].history
            if h.has_changes() and (h.added or h.deleted):
                novo = h.added[0] if h.added else None
                velho = h.deleted[0] if h.deleted else None
                if _valor(novo) != _valor(velho):  # compara o valor real; só grava o mascarado
                    antes[c.key], depois[c.key] = _campo(c.key, velho), _campo(c.key, novo)
        for nome in regra.colecoes:
            h = estado.attrs[nome].history
            if h.added or h.deleted:
                mantidos = list(h.unchanged or ())
                antes[nome], depois[nome] = _nomes([*mantidos, *h.deleted]), _nomes([*mantidos, *h.added])
        if antes or depois:
            yield obj, regra, "ALTERAR", antes, depois


@event.listens_for(Session, "after_flush")
def _registrar(sessao: Session, _contexto) -> None:
    if sessao.info.get(SEM_AUDITORIA):
        return
    try:
        quem = sessao.info.get(_CHAVE) or {}
        for obj, regra, acao, antes, depois in list(_linhas(sessao)):
            chave = inspect(type(obj)).primary_key_from_instance(obj)
            sessao.add(AuditoriaLog(
                usuario_id=quem.get("usuario_id"), origem=quem.get("origem", "SISTEMA"), area=regra.area,
                entidade=type(obj).__table__.name, registro_id=":".join(str(k) for k in chave),
                rotulo=_rotulo(obj), acao=acao,
                antes=json.dumps(antes, ensure_ascii=False, default=str) if antes else None,
                depois=json.dumps(depois, ensure_ascii=False, default=str) if depois else None))
    except Exception as erro:  # sem registro não há alteração: a exceção desfaz a transação
        log.exception("Falha ao registrar a auditoria")
        raise AuditoriaFalhou("Falha ao registrar a auditoria") from erro


def definir_autor(sessao: Session, usuario_id: int, via_token: bool) -> None:
    """A requisição diz quem está agindo (chamado por usuario_atual)."""
    sessao.info[_CHAVE] = {"usuario_id": usuario_id, "origem": "TOKEN" if via_token else "USUARIO"}
