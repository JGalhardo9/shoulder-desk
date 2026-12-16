"""Aprovações de chamado.

Como funciona:
- o operador pede a aprovação de uma ou mais pessoas (qualquer usuário ativo: gerente, coordenador...),
  todas ao mesmo tempo ou em sequência; o assunto do catálogo que "exige aprovação" já abre pedindo
  aos aprovadores do cadastro;
- enquanto houver aprovação pendente o chamado fica em "Aguardando Aprovação" (pausa o SLA);
- em sequência, só decide quem está na vez (menor ordem ainda pendente); o próximo é avisado depois;
- uma reprovação encerra o pedido (as pendentes são retiradas); todas aprovadas também encerram;
- ao encerrar, o chamado volta a andar: "Andamento" se tem operador, senão o status inicial (fila);
- o aprovador enxerga o chamado (só a parte pública), mesmo sem ser o solicitante.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Aprovacao, Chamado, DecisaoAprovacao, Interacao, Status, Usuario
from app.models.base import agora_utc
from app.schemas.chamados import AprovacaoCancelar, AprovacaoDecidir, AprovacaoPedir
from app.services import notificacoes
from app.services import sla as sla_servico
from app.services.chamados import ENCERRADOS, RegraViolada, _eh_operador, registrar_log, status_inicial

STATUS_AGUARDANDO = "Aguardando Aprovação"
STATUS_APOS = "Andamento"


def pendentes(chamado: Chamado) -> list[Aprovacao]:
    return [a for a in chamado.aprovacoes if a.decisao is None]


def na_vez(chamado: Chamado) -> list[Aprovacao]:
    """Quem pode decidir agora (em sequência, só a menor ordem pendente)."""
    p = pendentes(chamado)
    if not p:
        return []
    menor = min(a.ordem for a in p)
    return [a for a in p if a.ordem == menor]


def _status(db: Session, nome: str) -> Status:
    st = db.scalar(select(Status).where(Status.nome == nome, Status.ativo.is_(True)))
    if st is None:
        raise RegraViolada(f"Status '{nome}' não cadastrado ou inativo.")
    return st


def _mudar_status(db: Session, chamado: Chamado, interacao: Interacao, novo: Status, usuario: Usuario) -> None:
    """Troca de status feita pelo próprio fluxo (o aprovador pode não ser operador)."""
    if novo.id == chamado.status_id:
        return
    anterior = chamado.status
    interacao.status_anterior = anterior
    interacao.status = novo
    chamado.status = novo
    sla_servico.mudou_status(db, chamado, anterior.situacao, novo.situacao, agora_utc())
    registrar_log(db, chamado, usuario, "STATUS", de=anterior.nome, para=novo.nome)


def _nomes(usuarios: list[Usuario]) -> str:
    nomes = [u.nome for u in usuarios]
    return nomes[0] if len(nomes) == 1 else ", ".join(nomes[:-1]) + " e " + nomes[-1]


def _criar(chamado: Chamado, aprovadores: list[Usuario], ordens: list[int]) -> None:
    for u, ordem in zip(aprovadores, ordens, strict=True):
        chamado.aprovacoes.append(Aprovacao(aprovador=u, ordem=ordem))


# ---------------------------------------------------------------------------
# Pedir
# ---------------------------------------------------------------------------

def validar_aprovadores(db: Session, ids: list[int], usuario: Usuario) -> list[Usuario]:
    ids = list(dict.fromkeys(ids))  # sem repetir, mantendo a ordem
    if not ids:
        raise RegraViolada("Escolha quem deve aprovar.")
    aprovadores = []
    for id_ in ids:
        u = db.get(Usuario, id_)
        if u is None or not u.ativo:
            raise RegraViolada("Escolha aprovadores ativos.")
        aprovadores.append(u)
    if usuario.id in ids:
        raise RegraViolada("Você não pode aprovar o próprio pedido.")
    return aprovadores


def pedir_na_resposta(db: Session, chamado: Chamado, aprovadores: list[Usuario], sequencial: bool,
                      usuario: Usuario) -> None:
    """Operador respondeu mudando o status para 'Aguardando Aprovação' (sem commit: a resposta grava)."""
    _criar(chamado, aprovadores, list(range(1, len(aprovadores) + 1)) if sequencial else [1] * len(aprovadores))
    registrar_log(db, chamado, usuario, "APROVACAO_PEDIDA", aprovadores=[u.nome for u in aprovadores],
                  sequencial=sequencial)
    db.flush()
    notificacoes.aprovacao_pedida(db, chamado, [a.aprovador for a in na_vez(chamado)], usuario)


def pedir(db: Session, chamado: Chamado, dados: AprovacaoPedir, usuario: Usuario) -> Interacao:
    if chamado.status.situacao in ENCERRADOS:
        raise RegraViolada("Chamado encerrado não pode pedir aprovação.")
    if pendentes(chamado):
        raise RegraViolada("Já existe um pedido de aprovação em andamento. Cancele-o antes de pedir outro.")
    aprovadores = validar_aprovadores(db, dados.aprovadores_ids, usuario)
    ids = [u.id for u in aprovadores]

    aguardando = _status(db, STATUS_AGUARDANDO)
    _criar(chamado, aprovadores, list(range(1, len(ids) + 1)) if dados.sequencial else [1] * len(ids))

    modo = " (um de cada vez, nesta ordem)" if dados.sequencial and len(ids) > 1 else ""
    texto = f"Aprovação pedida a {_nomes(aprovadores)}{modo}."
    if dados.mensagem:
        texto += f"\n{dados.mensagem}"
    interacao = Interacao(chamado=chamado, autor=usuario, texto=texto, publica=True)
    db.add(interacao)
    _mudar_status(db, chamado, interacao, aguardando, usuario)
    registrar_log(db, chamado, usuario, "APROVACAO_PEDIDA", aprovadores=[u.nome for u in aprovadores],
                  sequencial=dados.sequencial)
    chamado.atualizado_em = agora_utc()
    db.flush()
    notificacoes.aprovacao_pedida(db, chamado, [a.aprovador for a in na_vez(chamado)], usuario)
    db.commit()
    return interacao


def pedir_na_abertura(db: Session, chamado: Chamado, usuario: Usuario) -> None:
    """Assunto que exige aprovação: já abre pedindo aos aprovadores do cadastro (chamado ainda sem commit)."""
    ac = chamado.auto_categoria
    if ac is None or not ac.exige_aprovacao:
        return
    cadastrados = [a for a in ac.aprovadores if a.usuario.ativo and a.usuario_id != chamado.solicitante_id]
    if not cadastrados:
        return  # sem aprovador cadastrado: o operador pede na mão, se precisar
    aguardando = db.scalar(select(Status).where(Status.nome == STATUS_AGUARDANDO, Status.ativo.is_(True)))
    if aguardando is None:
        return
    _criar(chamado, [a.usuario for a in cadastrados], [a.ordem for a in cadastrados])
    anterior = chamado.status
    chamado.status = aguardando
    sla_servico.mudou_status(db, chamado, anterior.situacao, aguardando.situacao, agora_utc())
    registrar_log(db, chamado, usuario, "APROVACAO_PEDIDA", aprovadores=[a.usuario.nome for a in cadastrados],
                  automatica=True)
    db.flush()
    notificacoes.aprovacao_pedida(db, chamado, [a.aprovador for a in na_vez(chamado)], usuario)


# ---------------------------------------------------------------------------
# Decidir e cancelar
# ---------------------------------------------------------------------------

def _encerrar_pedido(db: Session, chamado: Chamado, interacao: Interacao, usuario: Usuario) -> None:
    """Pedido terminou: o chamado volta a andar (se ainda estiver esperando a aprovação)."""
    if chamado.status.nome != STATUS_AGUARDANDO:
        return
    destino = _status(db, STATUS_APOS) if chamado.operador_id else status_inicial(db)
    _mudar_status(db, chamado, interacao, destino, usuario)


def decidir(db: Session, chamado: Chamado, dados: AprovacaoDecidir, usuario: Usuario) -> Interacao:
    minha = next((a for a in na_vez(chamado) if a.aprovador_id == usuario.id), None)
    if minha is None:
        if any(a.aprovador_id == usuario.id for a in pendentes(chamado)):
            raise RegraViolada("Ainda não é a sua vez: este pedido é aprovado em sequência.")
        raise RegraViolada("Não há aprovação pendente com você neste chamado.")
    if not dados.aprovado and not dados.justificativa:
        raise RegraViolada("Diga o motivo da reprovação.")

    agora = agora_utc()
    minha.decisao = DecisaoAprovacao.APROVADO if dados.aprovado else DecisaoAprovacao.REPROVADO
    minha.justificativa = dados.justificativa
    minha.decidido_em = agora

    texto = f"{'Aprovado' if dados.aprovado else 'Reprovado'} por {usuario.nome}."
    if dados.justificativa:
        texto += f"\n{dados.justificativa}"
    interacao = Interacao(chamado=chamado, autor=usuario, texto=texto, publica=True)
    db.add(interacao)
    registrar_log(db, chamado, usuario, "APROVADO" if dados.aprovado else "REPROVADO")

    if not dados.aprovado:
        for a in pendentes(chamado):  # reprovou: o pedido acaba aqui
            chamado.aprovacoes.remove(a)
            db.delete(a)
    restantes = pendentes(chamado)
    final = not restantes
    if final:
        _encerrar_pedido(db, chamado, interacao, usuario)
    chamado.atualizado_em = agora
    db.flush()

    notificacoes.aprovacao_decidida(db, chamado, usuario, aprovado=dados.aprovado, final=final)
    if restantes and minha.ordem < min(a.ordem for a in restantes):  # sequência: avisa o próximo
        notificacoes.aprovacao_sua_vez(db, chamado, [a.aprovador for a in na_vez(chamado)], usuario)
    db.commit()
    return interacao


def cancelar(db: Session, chamado: Chamado, dados: AprovacaoCancelar, usuario: Usuario) -> Interacao:
    abertas = pendentes(chamado)
    if not abertas:
        raise RegraViolada("Não há pedido de aprovação em andamento.")
    nomes = [a.aprovador.nome for a in abertas]
    for a in abertas:
        chamado.aprovacoes.remove(a)
        db.delete(a)
    texto = "Pedido de aprovação cancelado."
    if dados.motivo:
        texto += f"\n{dados.motivo}"
    interacao = Interacao(chamado=chamado, autor=usuario, texto=texto, publica=True)
    db.add(interacao)
    registrar_log(db, chamado, usuario, "APROVACAO_CANCELADA", aprovadores=nomes)
    _encerrar_pedido(db, chamado, interacao, usuario)
    chamado.atualizado_em = agora_utc()
    db.commit()
    return interacao


def pode_ver(chamado: Chamado, usuario: Usuario) -> bool:
    """Aprovador (atual ou de um pedido antigo) enxerga o chamado mesmo sem ser operador."""
    return _eh_operador(usuario) or any(a.aprovador_id == usuario.id for a in chamado.aprovacoes)
