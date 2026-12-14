"""Regras de negócio dos chamados.

As rotas (app/api/chamados.py) só recebem a requisição e chamam estas funções.
Erros de regra viram HTTP 4xx via RegraViolada.
"""

import json
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.codigo_chamado import gerar_codigo
from app.models import (
    AutoCategoria,
    Canal,
    Categoria,
    Causa,
    Chamado,
    ChamadoLog,
    Comentario,
    FormaAtendimento,
    FrasePronta,
    Grupo,
    GrupoOperador,
    Interacao,
    MatrizPrioridade,
    Nivel,
    Perfil,
    SituacaoStatus,
    Status,
    SubCategoria,
    Terceiro,
    Tipo,
    TipoOcorrencia,
    Usuario,
)
from app.models.base import agora_utc
from app.schemas.chamados import ChamadoAlterar, ChamadoCriar, ComentarioCriar, InteracaoCriar

CANAL_PADRAO_SOLICITANTE = "Portal do Solicitante"
CANAL_PADRAO_OPERADOR = "Internamente"
ENCERRADOS = (SituacaoStatus.FINALIZADO, SituacaoStatus.CANCELADO)


class RegraViolada(HTTPException):
    def __init__(self, mensagem: str, codigo: int = status.HTTP_422_UNPROCESSABLE_CONTENT):
        super().__init__(codigo, mensagem)


# ---------------------------------------------------------------------------
# Auxiliares
# ---------------------------------------------------------------------------

def _eh_operador(u: Usuario) -> bool:
    return u.perfil in (Perfil.OPERADOR, Perfil.ADMINISTRADOR)


def _buscar(db: Session, modelo, id_: int | None, nome: str, exigir_ativo: bool = True):
    """Carrega um cadastro referenciado no corpo da requisição (422 se não existir/inativo)."""
    if id_ is None:
        return None
    obj = db.get(modelo, id_)
    if obj is None:
        raise RegraViolada(f"{nome} {id_} não existe.")
    if exigir_ativo and not getattr(obj, "ativo", True):
        raise RegraViolada(f"{nome} '{getattr(obj, 'nome', id_)}' está desativado(a).")
    return obj


def _utc(d: datetime | None) -> datetime | None:
    """Datas recebidas com fuso viram UTC sem fuso (como o banco guarda)."""
    if d is None or d.tzinfo is None:
        return d
    return d.astimezone(UTC).replace(tzinfo=None)


def calcular_prioridade(db: Session, impacto: int, urgencia: int) -> int:
    linha = db.get(MatrizPrioridade, (int(impacto), int(urgencia)))
    if linha is None:
        raise RegraViolada("Combinação de impacto e urgência não cadastrada na matriz.")
    return linha.prioridade_id


def status_inicial(db: Session) -> Status:
    s = db.scalar(select(Status).where(Status.inicial, Status.ativo))
    if s is None:
        raise RegraViolada("Nenhum status inicial cadastrado.", status.HTTP_409_CONFLICT)
    return s


def registrar_log(db: Session, chamado: Chamado, usuario: Usuario | None, acao: str, **detalhe) -> None:
    db.add(ChamadoLog(
        chamado=chamado,
        usuario_id=usuario.id if usuario else None,
        acao=acao,
        detalhe=json.dumps(detalhe, ensure_ascii=False, default=str) if detalhe else None,
    ))


def garantir_acesso(chamado: Chamado | None, usuario: Usuario) -> Chamado:
    """Solicitante só enxerga os próprios chamados (para ele, o dos outros "não existe")."""
    if chamado is None or (not _eh_operador(usuario) and chamado.solicitante_id != usuario.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chamado não encontrado.")
    return chamado


def _validar_operador(db: Session, operador_id: int, grupo_id: int | None) -> Usuario:
    op = _buscar(db, Usuario, operador_id, "Operador")
    if not _eh_operador(op):
        raise RegraViolada(f"'{op.nome}' não é operador.")
    if grupo_id is not None:
        membro = db.scalar(select(exists().where(GrupoOperador.grupo_id == grupo_id,
                                                 GrupoOperador.usuario_id == op.id)))
        if not membro:
            raise RegraViolada(f"'{op.nome}' não faz parte do grupo de destino.")
    return op


def _validar_sub_categoria(db: Session, sub_categoria_id: int | None, categoria_id: int | None) -> None:
    if sub_categoria_id is None:
        return
    sub = _buscar(db, SubCategoria, sub_categoria_id, "Sub-categoria")
    if categoria_id is not None and sub.categoria_id != categoria_id:
        raise RegraViolada("A sub-categoria não pertence à categoria informada.")


# ---------------------------------------------------------------------------
# Abrir
# ---------------------------------------------------------------------------

def abrir_chamado(db: Session, dados: ChamadoCriar, usuario: Usuario) -> Chamado:
    operador = _eh_operador(usuario)

    # quem pede
    if operador and dados.solicitante_id is not None:
        solicitante = _buscar(db, Usuario, dados.solicitante_id, "Solicitante")
    else:
        solicitante = usuario

    # canal
    if dados.canal_id is not None:
        canal = _buscar(db, Canal, dados.canal_id, "Canal")
    else:
        nome_canal = CANAL_PADRAO_OPERADOR if operador else CANAL_PADRAO_SOLICITANTE
        canal = db.scalar(select(Canal).where(Canal.nome == nome_canal))
        if canal is None:
            raise RegraViolada(f"Canal padrão '{nome_canal}' não cadastrado; informe canal_id.")

    # o que (auto-categoria preenche o resto)
    ac = _buscar(db, AutoCategoria, dados.auto_categoria_id, "Item do catálogo")
    chamado = Chamado(
        codigo=gerar_codigo(db),
        solicitante=solicitante,
        aberto_por=usuario,
        unidade_id=solicitante.unidade_id,
        canal=canal,
        assunto=dados.assunto or ac.assunto,
        descricao=dados.descricao,
        auto_categoria=ac,
        status=status_inicial(db),
    )
    if ac is not None:
        chamado.grupo_id = ac.grupo_id
        chamado.tipo_ocorrencia_id = ac.tipo_ocorrencia_id
        chamado.categoria_id = ac.categoria_id
        chamado.sub_categoria_id = ac.sub_categoria_id
        chamado.tipo_id = ac.tipo_id

    # classificação manual: só operador
    if operador:
        manuais = {
            "grupo_id": (Grupo, "Grupo"),
            "tipo_ocorrencia_id": (TipoOcorrencia, "Tipo de ocorrência"),
            "categoria_id": (Categoria, "Categoria"),
            "sub_categoria_id": (SubCategoria, "Sub-categoria"),
            "tipo_id": (Tipo, "Tipo"),
        }
        for campo, (modelo, nome) in manuais.items():
            valor = getattr(dados, campo)
            if valor is not None:
                _buscar(db, modelo, valor, nome)
                setattr(chamado, campo, valor)
        _validar_sub_categoria(db, chamado.sub_categoria_id, chamado.categoria_id)

    # prioridade: informada > auto-categoria > baixa
    chamado.impacto = dados.impacto or (ac.impacto if ac else Nivel.BAIXA)
    chamado.urgencia = dados.urgencia or (ac.urgencia if ac else Nivel.BAIXA)
    chamado.prioridade_id = calcular_prioridade(db, chamado.impacto, chamado.urgencia)

    db.add(chamado)
    db.flush()
    registrar_log(db, chamado, usuario, "CRIADO", codigo=chamado.codigo, canal=canal.nome,
                  grupo_id=chamado.grupo_id, prioridade_id=chamado.prioridade_id)
    db.commit()
    return chamado


# ---------------------------------------------------------------------------
# Interagir (responder, mudar status, transferir, finalizar...)
# ---------------------------------------------------------------------------

def registrar_interacao(db: Session, chamado: Chamado, dados: InteracaoCriar, usuario: Usuario) -> Interacao:
    operador = _eh_operador(usuario)
    encerrado = chamado.status.situacao in ENCERRADOS
    acoes_de_operador = [dados.status_id, dados.causa_id, dados.transferir_grupo_id, dados.transferir_operador_id,
                         dados.forma_atendimento_id, dados.minutos_gastos, dados.terceiro_id,
                         dados.protocolo_terceiro, dados.agendamento_inicio, dados.agendamento_fim]

    if not operador:
        if any(v is not None for v in acoes_de_operador) or not dados.publica:
            raise RegraViolada("O solicitante só pode enviar mensagens.", status.HTTP_403_FORBIDDEN)
        if encerrado:
            raise RegraViolada("Chamado encerrado. Abra um novo chamado se o problema continuar.")

    texto = dados.texto
    frase = _buscar(db, FrasePronta, dados.frase_pronta_id, "Frase pronta")
    if frase and not texto:
        texto = frase.texto

    if not texto and all(v is None for v in acoes_de_operador):
        raise RegraViolada("Nada a registrar: escreva uma mensagem ou escolha uma ação.")

    novo_status = _buscar(db, Status, dados.status_id, "Status")
    if encerrado and (novo_status is None or novo_status.situacao in ENCERRADOS):
        raise RegraViolada("Chamado encerrado: para registrar algo, reabra mudando para um status aberto.")

    _buscar(db, FormaAtendimento, dados.forma_atendimento_id, "Forma de atendimento")
    interacao = Interacao(
        chamado=chamado, autor=usuario, texto=texto, publica=dados.publica,
        forma_atendimento_id=dados.forma_atendimento_id, minutos_gastos=dados.minutos_gastos,
        frase_pronta_id=dados.frase_pronta_id, protocolo_terceiro=dados.protocolo_terceiro,
    )
    agora = agora_utc()

    # --- status ---
    if novo_status is not None and novo_status.id != chamado.status_id:
        anterior = chamado.status
        if novo_status.situacao == SituacaoStatus.FINALIZADO:
            causa = _buscar(db, Causa, dados.causa_id, "Causa")
            if causa is None:
                raise RegraViolada("Informe a causa para finalizar o chamado.")
            chamado.causa = causa
            chamado.resolvido_em = agora
            chamado.cancelado_em = None
            # resolvido no primeiro contato: nenhum operador tinha respondido antes
            chamado.resolvido_primeiro_contato = not db.scalar(select(exists().where(
                Interacao.chamado_id == chamado.id, Interacao.autor_id != chamado.solicitante_id,
                Interacao.texto.is_not(None))))
            interacao.causa_id = causa.id
        elif novo_status.situacao == SituacaoStatus.CANCELADO:
            chamado.cancelado_em = agora
            chamado.resolvido_em = None
        elif anterior.situacao in ENCERRADOS:  # reabertura
            chamado.resolvido_em = chamado.cancelado_em = chamado.causa_id = None
            chamado.resolvido_primeiro_contato = False
            registrar_log(db, chamado, usuario, "REABERTO")

        interacao.status_anterior = anterior
        interacao.status = novo_status
        chamado.status = novo_status
        registrar_log(db, chamado, usuario, "STATUS", de=anterior.nome, para=novo_status.nome)
    elif dados.causa_id is not None:
        raise RegraViolada("A causa só é informada ao finalizar o chamado.")

    # --- transferência ---
    if dados.transferir_grupo_id is not None or dados.transferir_operador_id is not None:
        grupo = _buscar(db, Grupo, dados.transferir_grupo_id, "Grupo")
        op = None
        if dados.transferir_operador_id is not None:
            op = _validar_operador(db, dados.transferir_operador_id, grupo.id if grupo else None)
        de = {"grupo_id": chamado.grupo_id, "operador_id": chamado.operador_id}
        if grupo is not None:
            chamado.grupo = grupo
            chamado.operador = op  # trocar de grupo sem operador = volta para a fila do grupo
            interacao.transferido_grupo = grupo
        if op is not None:
            chamado.operador = op
            interacao.transferido_operador = op
        registrar_log(db, chamado, usuario, "TRANSFERENCIA", de=de,
                      para={"grupo_id": chamado.grupo_id, "operador_id": chamado.operador_id})

    # --- terceiros e agenda ---
    if dados.terceiro_id is not None:
        chamado.terceiro = _buscar(db, Terceiro, dados.terceiro_id, "Terceiro")
        interacao.terceiro_id = dados.terceiro_id
    if dados.agendamento_inicio is not None or dados.agendamento_fim is not None:
        chamado.agendamento_inicio = _utc(dados.agendamento_inicio)
        chamado.agendamento_fim = _utc(dados.agendamento_fim)
        registrar_log(db, chamado, usuario, "AGENDAMENTO", inicio=chamado.agendamento_inicio,
                      fim=chamado.agendamento_fim)

    # --- primeiro atendimento: primeira resposta pública de um operador ---
    if operador and texto and dados.publica and chamado.primeiro_atendimento_em is None:
        chamado.primeiro_atendimento_em = agora

    chamado.atualizado_em = agora
    db.add(interacao)
    db.commit()
    return interacao


# ---------------------------------------------------------------------------
# Outras ações do operador
# ---------------------------------------------------------------------------

def assumir(db: Session, chamado: Chamado, usuario: Usuario) -> Chamado:
    if chamado.status.situacao in ENCERRADOS:
        raise RegraViolada("Chamado encerrado não pode ser assumido.")
    if chamado.operador_id == usuario.id:
        return chamado
    registrar_log(db, chamado, usuario, "ASSUMIDO", operador_anterior_id=chamado.operador_id)
    chamado.operador = usuario
    chamado.atualizado_em = agora_utc()
    db.commit()
    return chamado


def alterar_classificacao(db: Session, chamado: Chamado, dados: ChamadoAlterar, usuario: Usuario) -> Chamado:
    alteracoes = dados.model_dump(exclude_unset=True)
    referencias = {
        "tipo_ocorrencia_id": (TipoOcorrencia, "Tipo de ocorrência"),
        "categoria_id": (Categoria, "Categoria"),
        "sub_categoria_id": (SubCategoria, "Sub-categoria"),
        "tipo_id": (Tipo, "Tipo"),
    }
    antes, depois = {}, {}
    for campo, valor in alteracoes.items():
        if campo in ("assunto", "impacto", "urgencia") and valor is None:
            continue  # não aceitam vazio
        if campo in referencias and valor is not None:
            modelo, nome = referencias[campo]
            _buscar(db, modelo, valor, nome)
        if getattr(chamado, campo) != valor:
            antes[campo], depois[campo] = getattr(chamado, campo), valor
            setattr(chamado, campo, valor)

    # mudou a categoria e a sub-categoria antiga não é dela: limpa
    if "categoria_id" in depois and "sub_categoria_id" not in alteracoes and chamado.sub_categoria_id:
        sub = db.get(SubCategoria, chamado.sub_categoria_id)
        if sub.categoria_id != chamado.categoria_id:
            antes["sub_categoria_id"], depois["sub_categoria_id"] = chamado.sub_categoria_id, None
            chamado.sub_categoria_id = None
    _validar_sub_categoria(db, chamado.sub_categoria_id, chamado.categoria_id)

    if "impacto" in depois or "urgencia" in depois:
        nova = calcular_prioridade(db, chamado.impacto, chamado.urgencia)
        if nova != chamado.prioridade_id:
            antes["prioridade_id"], depois["prioridade_id"] = chamado.prioridade_id, nova
            chamado.prioridade_id = nova

    if depois:
        registrar_log(db, chamado, usuario, "CATEGORIZACAO", antes=antes, depois=depois)
        chamado.atualizado_em = agora_utc()
        db.commit()
    return chamado


def comentar(db: Session, chamado: Chamado, dados: ComentarioCriar, usuario: Usuario) -> Comentario:
    mencionados = []
    for uid in dict.fromkeys(dados.mencionar_ids):  # sem repetir
        u = _buscar(db, Usuario, uid, "Usuário mencionado")
        if not _eh_operador(u):
            raise RegraViolada(f"Só operadores podem ser mencionados ('{u.nome}' não é).")
        mencionados.append(u)
    comentario = Comentario(chamado=chamado, autor=usuario, texto=dados.texto, mencionados=mencionados)
    db.add(comentario)
    db.commit()
    return comentario
