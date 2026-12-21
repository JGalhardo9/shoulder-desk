"""Rotas de chamados. As regras ficam em app/services/chamados.py."""

import uuid
from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.api.usuario_atual import OperadorAtual, UsuarioAtual, eh_operador
from app.config import get_settings
from app.db import get_db
from app.models import Anexo, Aprovacao, Chamado, Interacao, Status, Tag, Usuario
from app.models.base import agora_utc
from app.schemas.chamados import (
    Aba,
    AgendaItem,
    AgendamentoCriar,
    AnexoOut,
    AprovacaoCancelar,
    AprovacaoDecidir,
    AprovacaoOut,
    AprovacaoPedir,
    ChamadoAlterar,
    ChamadoCriar,
    ChamadoDetalhe,
    ChamadoItem,
    ComentarioCriar,
    ComentarioOut,
    Contadores,
    Desagendar,
    FiltrosLista,
    InteracaoCriar,
    InteracaoOut,
    MinhaAprovacao,
    MinhasAprovacoes,
    Pagina,
    SlaResumo,
)
from app.services import aprovacoes as fluxo_aprovacao
from app.services import chamados as regras
from app.services import visoes
from app.services import sla as sla_servico
from app.services.chamados import ENCERRADOS, RegraViolada, garantir_acesso

router = APIRouter(prefix="/chamados", tags=["Chamados"])
DB = Annotated[Session, Depends(get_db)]


def _carregar(db: Session, id_: int, usuario: Usuario) -> Chamado:
    return garantir_acesso(db.get(Chamado, id_), usuario)


# ---------------------------------------------------------------------------
# Lista e contadores
# ---------------------------------------------------------------------------

def _filtro_aba(aba: Aba, usuario: Usuario):
    aberto = Chamado.status.has(Status.situacao.not_in(ENCERRADOS))
    return {
        Aba.EM_ABERTO: [aberto],
        Aba.MEUS: [aberto, Chamado.operador_id == usuario.id],
        Aba.NA_FILA: [aberto, Chamado.operador_id.is_(None)],
        Aba.NAO_CATEGORIZADOS: [aberto, Chamado.grupo_id.is_(None)],
        Aba.ENCERRADOS: [Chamado.status.has(Status.situacao.in_(ENCERRADOS))],
        Aba.TODOS: [],
    }[aba]


def _visiveis(usuario: Usuario):
    return [] if eh_operador(usuario) else [Chamado.solicitante_id == usuario.id]


@router.get("", response_model=Pagina, summary="Listar chamados")
def listar(
    db: DB,
    usuario: UsuarioAtual,
    aba: Aba | None = None,
    status_id: int | None = None,
    grupo_id: int | None = None,
    operador_id: int | None = None,
    solicitante_id: int | None = None,
    prioridade_id: int | None = None,
    tag_id: list[int] | None = Query(None, description="Só operadores. Repetido = o chamado precisa ter todas"),
    busca: str | None = Query(None, description="Código, assunto ou nome do solicitante"),
    visao: int | None = Query(None, description="Id de uma visão salva: seus filtros valem, e os parâmetros acima, se enviados, os substituem"),
    pagina: int = Query(1, ge=1),
    tamanho: int = Query(30, ge=1, le=100),
):
    enviados = {"aba": aba, "status_id": status_id, "grupo_id": grupo_id, "operador_id": operador_id,
                "solicitante_id": solicitante_id, "prioridade_id": prioridade_id,
                "tag_id": tag_id or None, "busca": busca if busca and busca.strip() else None}
    base = visoes.filtros_da_visao(db, usuario, visao) if visao is not None else {}
    f = FiltrosLista.model_validate({**base, **{k: v for k, v in enviados.items() if v is not None}})
    aba = f.aba or Aba.EM_ABERTO
    status_id, grupo_id, operador_id = f.status_id, f.grupo_id, f.operador_id
    solicitante_id, prioridade_id, tag_id, busca = f.solicitante_id, f.prioridade_id, f.tag_id, f.busca
    filtros = _visiveis(usuario) + _filtro_aba(aba, usuario)
    for coluna, valor in [(Chamado.status_id, status_id), (Chamado.grupo_id, grupo_id),
                          (Chamado.operador_id, operador_id), (Chamado.solicitante_id, solicitante_id),
                          (Chamado.prioridade_id, prioridade_id)]:
        if valor is not None:
            filtros.append(coluna == valor)
    if tag_id and eh_operador(usuario):  # etiqueta é interna: o solicitante nem percebe o filtro
        for t in dict.fromkeys(tag_id):
            filtros.append(Chamado.tags.any(Tag.id == t))
    if busca and busca.strip():
        termo = f"%{busca.strip()}%"
        filtros.append(or_(Chamado.codigo.ilike(termo), Chamado.assunto.ilike(termo),
                           Chamado.solicitante.has(Usuario.nome.ilike(termo))))

    total = db.scalar(select(func.count(Chamado.id)).where(*filtros))
    chamados = db.scalars(
        select(Chamado).where(*filtros).options(selectinload(Chamado.tags))
        .order_by(Chamado.criado_em.desc(), Chamado.id.desc())
        .offset((pagina - 1) * tamanho).limit(tamanho)
    ).all()

    # totais de interações e anexos numa consulta só (o solicitante só conta o que é público)
    ids = [c.id for c in chamados]
    cond_inter = [Interacao.chamado_id.in_(ids)] + ([] if eh_operador(usuario) else [Interacao.publica])
    interacoes = dict(db.execute(select(Interacao.chamado_id, func.count())
                                 .where(*cond_inter).group_by(Interacao.chamado_id)).all())
    anexos = dict(db.execute(select(Anexo.chamado_id, func.count())
                             .where(Anexo.chamado_id.in_(ids)).group_by(Anexo.chamado_id)).all())

    operador = eh_operador(usuario)
    calendario = sla_servico.carregar_calendario(db) if operador else None
    agora = agora_utc()
    itens = []
    for c in chamados:
        item = ChamadoItem.model_validate(c)
        if not operador:
            item.tags = []
        if calendario:
            resumo = sla_servico.resumo(c, agora, calendario)
            item.sla_resumo = SlaResumo.model_validate(resumo) if resumo else None
        item.total_interacoes = interacoes.get(c.id, 0)
        item.total_anexos = anexos.get(c.id, 0)
        itens.append(item)
    return Pagina(itens=itens, total=total, pagina=pagina, tamanho=tamanho)


@router.get("/contadores", response_model=Contadores, summary="Totais para os cards e abas")
def contadores(db: DB, usuario: UsuarioAtual):
    def contar(aba: Aba) -> int:
        return db.scalar(select(func.count(Chamado.id)).where(*_visiveis(usuario), *_filtro_aba(aba, usuario)))

    por_status = dict(db.execute(
        select(Status.nome, func.count(Chamado.id)).join(Chamado.status)
        .where(*_visiveis(usuario), Status.situacao.not_in(ENCERRADOS))
        .group_by(Status.nome)
    ).all())
    return Contadores(em_aberto=contar(Aba.EM_ABERTO), meus=contar(Aba.MEUS), na_fila=contar(Aba.NA_FILA),
                      nao_categorizados=contar(Aba.NAO_CATEGORIZADOS), por_status=por_status)


# ---------------------------------------------------------------------------
# Abrir e detalhar
# ---------------------------------------------------------------------------

@router.post("", response_model=ChamadoDetalhe, status_code=status.HTTP_201_CREATED, summary="Abrir chamado")
def abrir(dados: ChamadoCriar, db: DB, usuario: UsuarioAtual):
    chamado = regras.abrir_chamado(db, dados, usuario)
    return _detalhe(db, chamado, usuario)


@router.get("/{id_}", response_model=ChamadoDetalhe, summary="Detalhe do chamado")
def detalhe(id_: int, db: DB, usuario: UsuarioAtual):
    return _detalhe(db, _carregar(db, id_, usuario), usuario)


def _detalhe(db: Session, chamado: Chamado, usuario: Usuario) -> ChamadoDetalhe:
    db.refresh(chamado)
    operador = eh_operador(usuario)
    interacoes = [i for i in chamado.interacoes if operador or i.publica]
    ids_visiveis = {i.id for i in interacoes}
    anexos = [a for a in chamado.anexos if a.interacao_id is None or a.interacao_id in ids_visiveis]

    dados = {campo: getattr(chamado, campo) for campo in ChamadoDetalhe.model_fields
             if hasattr(chamado, campo)
             and campo not in ("interacoes", "anexos", "comentarios", "logs", "campos_extras", "sla_resumo",
                               "aprovacoes", "tags")}
    return ChamadoDetalhe.model_validate({
        **dados,
        "total_interacoes": len(interacoes),
        "total_anexos": len(anexos),
        "tags": chamado.tags if operador else [],
        "interacoes": interacoes,
        "anexos": anexos,
        "campos_extras": regras.respostas_campos_extras(chamado),
        "aprovacoes": _aprovacoes(chamado),
        "sla_resumo": sla_servico.resumo(chamado, agora_utc(), sla_servico.carregar_calendario(db)) if operador else None,
        "comentarios": sorted(chamado.comentarios, key=lambda c: c.criado_em, reverse=True) if operador else [],
        "logs": sorted(chamado.logs, key=lambda l: (l.criado_em, l.id), reverse=True) if operador else [],
    }, from_attributes=True)


def _aprovacao_out(a: Aprovacao, vez: set[int]) -> AprovacaoOut:
    return AprovacaoOut.model_validate(a).model_copy(update={"na_vez": a.id in vez})


def _aprovacoes(chamado: Chamado) -> list[AprovacaoOut]:
    vez = {a.id for a in fluxo_aprovacao.na_vez(chamado)}
    return [_aprovacao_out(a, vez) for a in sorted(chamado.aprovacoes, key=lambda a: (a.criado_em, a.ordem, a.id))]


# ---------------------------------------------------------------------------
# Ações
# ---------------------------------------------------------------------------

@router.post("/{id_}/interacoes", response_model=InteracaoOut, status_code=status.HTTP_201_CREATED,
             summary="Responder / mudar status / transferir / finalizar")
def interagir(id_: int, dados: InteracaoCriar, db: DB, usuario: UsuarioAtual):
    """Solicitante: só envia mensagem (`texto`).

    Operador: pode também mudar `status_id` (finalizar exige `causa_id`),
    transferir (`transferir_grupo_id` / `transferir_operador_id`), registrar tempo,
    terceiro, agendamento e usar uma frase pronta. `publica: false` = comentário interno.
    """
    return regras.registrar_interacao(db, _carregar(db, id_, usuario), dados, usuario)


@router.put("/{id_}/agendamento", response_model=InteracaoOut, summary="Agendar ou remarcar o atendimento")
def agendar(id_: int, dados: AgendamentoCriar, db: DB, usuario: OperadorAtual):
    return regras.agendar(db, _carregar(db, id_, usuario), dados, usuario)


@router.post("/{id_}/agendamento/desmarcar", response_model=InteracaoOut, summary="Desmarcar o agendamento")
def desagendar(id_: int, dados: Desagendar, db: DB, usuario: OperadorAtual):
    return regras.desagendar(db, _carregar(db, id_, usuario), dados, usuario)


@router.post("/{id_}/aprovacoes", response_model=InteracaoOut, status_code=status.HTTP_201_CREATED,
             summary="Pedir aprovação")
def pedir_aprovacao(id_: int, dados: AprovacaoPedir, db: DB, usuario: OperadorAtual):
    """Chamado vai para "Aguardando Aprovação" (pausa o SLA) até todos aprovarem ou alguém reprovar."""
    return fluxo_aprovacao.pedir(db, _carregar(db, id_, usuario), dados, usuario)


@router.post("/{id_}/aprovacoes/decidir", response_model=InteracaoOut, summary="Aprovar ou reprovar (o aprovador)")
def decidir_aprovacao(id_: int, dados: AprovacaoDecidir, db: DB, usuario: UsuarioAtual):
    return fluxo_aprovacao.decidir(db, _carregar(db, id_, usuario), dados, usuario)


@router.post("/{id_}/aprovacoes/cancelar", response_model=InteracaoOut, summary="Cancelar o pedido de aprovação")
def cancelar_aprovacao(id_: int, dados: AprovacaoCancelar, db: DB, usuario: OperadorAtual):
    return fluxo_aprovacao.cancelar(db, _carregar(db, id_, usuario), dados, usuario)


@router.post("/{id_}/assumir", response_model=ChamadoDetalhe, summary="Assumir o chamado (operador)")
def assumir(id_: int, db: DB, usuario: OperadorAtual):
    chamado = regras.assumir(db, _carregar(db, id_, usuario), usuario)
    return _detalhe(db, chamado, usuario)


@router.patch("/{id_}", response_model=ChamadoDetalhe, summary="Classificar / alterar prioridade (operador)")
def alterar(id_: int, dados: ChamadoAlterar, db: DB, usuario: OperadorAtual):
    chamado = regras.alterar_classificacao(db, _carregar(db, id_, usuario), dados, usuario)
    return _detalhe(db, chamado, usuario)


@router.post("/{id_}/comentarios", response_model=ComentarioOut, status_code=status.HTTP_201_CREATED,
             summary="Comentário interno (operador)")
def comentar(id_: int, dados: ComentarioCriar, db: DB, usuario: OperadorAtual):
    return regras.comentar(db, _carregar(db, id_, usuario), dados, usuario)


# ---------------------------------------------------------------------------
# Anexos
# ---------------------------------------------------------------------------

@router.post("/{id_}/anexos", response_model=AnexoOut, status_code=status.HTTP_201_CREATED,
             summary="Enviar anexo (máx. 20 MB)")
async def enviar_anexo(
    id_: int,
    db: DB,
    usuario: UsuarioAtual,
    arquivo: UploadFile = File(...),
    interacao_id: Annotated[int | None, Form()] = None,
):
    chamado = _carregar(db, id_, usuario)
    if not eh_operador(usuario) and chamado.status.situacao in ENCERRADOS:
        raise RegraViolada("Chamado encerrado.")
    if interacao_id is not None:
        inter = db.get(Interacao, interacao_id)
        if inter is None or inter.chamado_id != chamado.id:
            raise RegraViolada("A interação informada não é deste chamado.")

    nome = Path(arquivo.filename or "arquivo").name.strip() or "arquivo"
    pasta = Path(get_settings().anexos_dir) / str(chamado.id)
    pasta.mkdir(parents=True, exist_ok=True)
    destino = pasta / f"{uuid.uuid4().hex}_{nome}"

    # grava em partes, parando se passar do limite
    tamanho = 0
    try:
        with destino.open("wb") as saida:
            while parte := await arquivo.read(1024 * 1024):
                tamanho += len(parte)
                if tamanho > Anexo.TAMANHO_MAXIMO_BYTES:
                    raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, "Arquivo maior que 20 MB.")
                saida.write(parte)
    except BaseException:
        destino.unlink(missing_ok=True)
        raise

    anexo = Anexo(chamado=chamado, interacao_id=interacao_id, nome_arquivo=nome[:260], caminho=str(destino),
                  content_type=(arquivo.content_type or "application/octet-stream")[:150],
                  tamanho_bytes=tamanho, enviado_por=usuario)
    db.add(anexo)
    regras.registrar_log(db, chamado, usuario, "ANEXO", arquivo=nome, bytes=tamanho)
    chamado.atualizado_em = agora_utc()
    db.commit()
    return anexo


anexos_router = APIRouter(prefix="/anexos", tags=["Chamados"])


@anexos_router.get("/{id_}", summary="Baixar anexo", response_class=FileResponse)
def baixar_anexo(id_: int, db: DB, usuario: UsuarioAtual):
    anexo = db.get(Anexo, id_)
    if anexo is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Anexo não encontrado.")
    garantir_acesso(anexo.chamado, usuario)
    if not eh_operador(usuario) and anexo.interacao is not None and not anexo.interacao.publica:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Anexo não encontrado.")
    if not Path(anexo.caminho).is_file():
        raise HTTPException(status.HTTP_410_GONE, "O arquivo não está mais disponível no servidor.")
    return FileResponse(anexo.caminho, media_type=anexo.content_type, filename=anexo.nome_arquivo)


# ---------------------------------------------------------------------------
# Agenda (operadores)
# ---------------------------------------------------------------------------

agenda_router = APIRouter(prefix="/agenda", tags=["Agenda"])


@agenda_router.get("", response_model=list[AgendaItem], summary="Atendimentos agendados num período")
def agenda(
    db: DB,
    usuario: OperadorAtual,
    de: datetime = Query(..., description="Início do período (com fuso, ex.: 2026-12-14T00:00:00-03:00)"),
    ate: datetime = Query(..., description="Fim do período (exclusivo)"),
    escopo: Literal["meus", "equipe", "todos"] = "equipe",
):
    filtros = [Chamado.agendamento_inicio.is_not(None),
               Chamado.agendamento_inicio < regras._utc(ate),
               func.coalesce(Chamado.agendamento_fim, Chamado.agendamento_inicio) >= regras._utc(de)]
    if escopo == "meus":
        filtros.append(Chamado.operador_id == usuario.id)
    elif escopo == "equipe":
        grupos = [g.id for g in usuario.grupos]
        filtros.append(or_(Chamado.operador_id == usuario.id, Chamado.grupo_id.in_(grupos)))
    chamados = db.scalars(select(Chamado).where(*filtros).order_by(Chamado.agendamento_inicio)).all()
    return [AgendaItem.model_validate(c) for c in chamados]


# ---------------------------------------------------------------------------
# Minhas aprovações (qualquer perfil: gerente de loja também aprova)
# ---------------------------------------------------------------------------

aprovacoes_router = APIRouter(prefix="/aprovacoes", tags=["Aprovações"])


@aprovacoes_router.get("", response_model=MinhasAprovacoes, summary="Aprovações pedidas a mim")
def minhas_aprovacoes(db: DB, usuario: UsuarioAtual,
                      situacao: Literal["pendentes", "decididas"] = "pendentes", limite: int = Query(50, le=200)):
    """`pendentes` = esperando a minha decisão (inclui as que ainda não estão na minha vez, em sequência)."""
    filtro = Aprovacao.decisao.is_(None) if situacao == "pendentes" else Aprovacao.decisao.is_not(None)
    ordem = Aprovacao.criado_em.desc() if situacao == "pendentes" else Aprovacao.decidido_em.desc()
    linhas = db.scalars(select(Aprovacao).where(Aprovacao.aprovador_id == usuario.id, filtro)
                        .order_by(ordem).limit(limite)).all()
    itens = []
    for a in linhas:
        vez = {x.id for x in fluxo_aprovacao.na_vez(a.chamado)}
        pedido = next((i for i in reversed(a.chamado.interacoes)
                       if i.texto and i.texto.startswith("Aprovação pedida")), None)
        itens.append(MinhaAprovacao(chamado=ChamadoItem.model_validate(a.chamado), aprovacao=_aprovacao_out(a, vez),
                                    pedido_por=pedido.autor.nome if pedido else a.chamado.aberto_por.nome))
    total = db.scalar(select(func.count()).select_from(Aprovacao)
                      .where(Aprovacao.aprovador_id == usuario.id, Aprovacao.decisao.is_(None)))
    return MinhasAprovacoes(itens=itens, pendentes=total)
