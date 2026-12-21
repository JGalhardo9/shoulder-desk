"""Quem é avisado de quê (o sino no topo).

Regras:
- nunca avisa quem fez a ação, nem usuário inativo;
- "responsáveis" de um chamado = o operador dele; sem operador, os operadores do grupo (a fila);
- o solicitante só recebe o que ele pode ver (resposta pública, status, quem está atendendo).
"""

from collections.abc import Iterable

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.models import Chamado, Grupo, GrupoOperador, Interacao, Notificacao, Perfil, SituacaoStatus, Status, Usuario
from app.models.base import agora_utc

OPERADORES = (Perfil.OPERADOR, Perfil.ADMINISTRADOR)


def _enviar(db: Session, chamado: Chamado, para: Iterable[Usuario | None], tipo: str, texto: str,
            autor: Usuario | None) -> None:
    vistos: set[int] = set()
    for u in para:
        if u is None or not u.ativo or u.id in vistos or (autor is not None and u.id == autor.id):
            continue
        vistos.add(u.id)
        db.add(Notificacao(usuario_id=u.id, chamado=chamado, autor_id=autor.id if autor else None,
                           tipo=tipo, texto=texto[:300]))


def operadores_do_grupo(db: Session, grupo_id: int | None) -> list[Usuario]:
    if grupo_id is None:
        return []
    return list(db.scalars(
        select(Usuario).join(GrupoOperador, GrupoOperador.usuario_id == Usuario.id)
        .where(GrupoOperador.grupo_id == grupo_id, Usuario.ativo.is_(True), Usuario.perfil.in_(OPERADORES))
    ))


def _responsaveis(db: Session, chamado: Chamado) -> list[Usuario]:
    return [chamado.operador] if chamado.operador is not None else operadores_do_grupo(db, chamado.grupo_id)


# ---------------------------------------------------------------------------
# Eventos
# ---------------------------------------------------------------------------

def chamado_aberto(db: Session, chamado: Chamado, autor: Usuario) -> None:
    if chamado.grupo_id is None:
        return  # vai para "Não categorizados"; ninguém em especial a avisar
    grupo = db.get(Grupo, chamado.grupo_id)
    _enviar(db, chamado, operadores_do_grupo(db, chamado.grupo_id), "NOVO_CHAMADO",
            f"Novo chamado na fila de {grupo.nome}", None if autor.id == chamado.solicitante_id else autor)
    if chamado.solicitante_id != autor.id:  # operador abriu em nome de alguém
        _enviar(db, chamado, [chamado.solicitante], "NOVO_CHAMADO", f"{autor.nome} abriu um chamado para você",
                autor)


def interacao(db: Session, chamado: Chamado, i: Interacao, autor: Usuario, *, operador: bool,
              status_anterior: Status | None) -> None:
    solicitante = chamado.solicitante
    novo = i.status if status_anterior is not None else None

    # --- para o solicitante: só o que ele vê ---
    if operador:
        partes = []
        if i.publica and i.texto:
            partes.append(f"{autor.nome} respondeu")
        if novo is not None:
            if novo.situacao == SituacaoStatus.FINALIZADO:
                partes.append("o chamado foi resolvido")
            elif novo.situacao == SituacaoStatus.CANCELADO:
                partes.append("o chamado foi cancelado")
            else:
                partes.append(f"o status mudou para {novo.nome}")
        if partes:
            texto = " e ".join(partes)
            _enviar(db, chamado, [solicitante], "STATUS" if novo is not None and not i.texto else "RESPOSTA",
                    texto[0].upper() + texto[1:], autor)

    # --- para a equipe ---
    if not operador and i.texto:
        _enviar(db, chamado, _responsaveis(db, chamado), "RESPOSTA", f"{autor.nome} respondeu", autor)
    elif operador and not i.publica and i.texto and i.transferido_grupo is None and i.transferido_operador is None:
        _enviar(db, chamado, [chamado.operador], "COMENTARIO", f"{autor.nome} deixou um comentário interno", autor)

    if i.transferido_operador is not None:
        _enviar(db, chamado, [i.transferido_operador], "TRANSFERENCIA",
                f"{autor.nome} transferiu o chamado para você", autor)
    elif i.transferido_grupo is not None:
        _enviar(db, chamado, operadores_do_grupo(db, i.transferido_grupo.id), "TRANSFERENCIA",
                f"Chamado transferido para a fila de {i.transferido_grupo.nome}", autor)


def assumido(db: Session, chamado: Chamado, autor: Usuario, operador_anterior: Usuario | None) -> None:
    _enviar(db, chamado, [chamado.solicitante], "ASSUMIDO", f"{autor.nome} está atendendo seu chamado", autor)
    _enviar(db, chamado, [operador_anterior], "ASSUMIDO", f"{autor.nome} assumiu um chamado que estava com você",
            autor)


def mencionados(db: Session, chamado: Chamado, autor: Usuario, usuarios: Iterable[Usuario]) -> None:
    _enviar(db, chamado, usuarios, "MENCAO", f"{autor.nome} mencionou você num comentário", autor)


def sla_vencido(db: Session, chamado: Chamado) -> None:
    _enviar(db, chamado, _responsaveis(db, chamado), "SLA_VIOLADO", "O prazo (SLA) do chamado venceu", None)


def sla_perto_de_vencer(db: Session, chamado: Chamado, minutos: int) -> None:
    _enviar(db, chamado, _responsaveis(db, chamado), "SLA_AVISO",
            f"O prazo (SLA) do chamado vence em {minutos} min", None)


def lembrete(db: Session, chamado: Chamado, texto: str) -> None:
    _enviar(db, chamado, _responsaveis(db, chamado), "LEMBRETE", texto, None)


def aprovacao_pedida(db: Session, chamado: Chamado, aprovadores: Iterable[Usuario], autor: Usuario) -> None:
    _enviar(db, chamado, aprovadores, "APROVACAO", f"{autor.nome} pediu a sua aprovação", autor)


def aprovacao_sua_vez(db: Session, chamado: Chamado, aprovadores: Iterable[Usuario], autor: Usuario) -> None:
    _enviar(db, chamado, aprovadores, "APROVACAO", f"{autor.nome} aprovou; agora é a sua vez de aprovar", autor)


def aprovacao_decidida(db: Session, chamado: Chamado, autor: Usuario, *, aprovado: bool, final: bool) -> None:
    verbo = "aprovou" if aprovado else "reprovou"
    _enviar(db, chamado, _responsaveis(db, chamado), "APROVACAO", f"{autor.nome} {verbo} o pedido", autor)
    if final:
        resultado = "aprovado" if aprovado else "reprovado"
        _enviar(db, chamado, [chamado.solicitante], "APROVACAO", f"Seu chamado foi {resultado}", autor)


# ---------------------------------------------------------------------------
# Leitura
# ---------------------------------------------------------------------------

def marcar_lidas(db: Session, usuario: Usuario, *, ids: Iterable[int] | None = None,
                 chamado_id: int | None = None) -> int:
    filtro = [Notificacao.usuario_id == usuario.id, Notificacao.lida_em.is_(None)]
    if ids is not None:
        filtro.append(Notificacao.id.in_(list(ids)))
    if chamado_id is not None:
        filtro.append(Notificacao.chamado_id == chamado_id)
    total = db.execute(update(Notificacao).where(*filtro).values(lida_em=agora_utc())).rowcount
    db.commit()
    return total


def marcar_vistas(db: Session, usuario: Usuario) -> int:
    total = db.execute(update(Notificacao).where(Notificacao.usuario_id == usuario.id, Notificacao.visto_em.is_(None))
                       .values(visto_em=agora_utc())).rowcount
    db.commit()
    return total


def apagar(db: Session, usuario: Usuario, *, ids: Iterable[int] | None = None, so_lidas: bool = False) -> int:
    """Apaga avisos da pessoa (nunca os de outra). Sem ids = todos (ou só os lidos)."""
    filtro = [Notificacao.usuario_id == usuario.id]
    if ids is not None:
        filtro.append(Notificacao.id.in_(list(ids)))
    if so_lidas:
        filtro.append(Notificacao.lida_em.is_not(None))
    total = db.execute(delete(Notificacao).where(*filtro)).rowcount
    db.commit()
    return total
