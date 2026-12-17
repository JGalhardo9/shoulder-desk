"""Regras de negócio dos chamados.

As rotas (app/api/chamados.py) só recebem a requisição e chamam estas funções.
Erros de regra viram HTTP 4xx via RegraViolada.
"""

import json
import re
from datetime import UTC, date, datetime

from fastapi import HTTPException, status
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.codigo_chamado import gerar_codigo
from app.models import (
    AutoCategoria,
    CampoExtra,
    Canal,
    Categoria,
    Causa,
    Chamado,
    ChamadoCampoExtra,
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
    TipoCampo,
    TipoOcorrencia,
    Usuario,
)
from app.models.base import agora_utc
from app.services import notificacoes
from app.services import sla as sla_servico
from app.schemas.chamados import (
    AgendamentoCriar,
    ChamadoAlterar,
    ChamadoCriar,
    ComentarioCriar,
    Desagendar,
    InteracaoCriar,
)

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
    """Solicitante só enxerga os próprios chamados (para ele, o dos outros "não existe").
    Quem foi chamado para aprovar também enxerga (a parte pública)."""
    if chamado is None or (not _eh_operador(usuario) and chamado.solicitante_id != usuario.id
                           and not any(a.aprovador_id == usuario.id for a in chamado.aprovacoes)):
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
# Campos extras
# ---------------------------------------------------------------------------

def _valor_campo(campo: CampoExtra, bruto: str | list[str] | None) -> str | None:
    """Confere a resposta de um campo extra e devolve o texto a gravar (None = vazio)."""
    if isinstance(bruto, list):
        if campo.tipo != TipoCampo.LISTA or not campo.multipla:
            raise RegraViolada(f"O campo '{campo.nome}' aceita um só valor.")
        valores = [v.strip() for v in bruto if v and v.strip()]
    else:
        valores = [bruto.strip()] if bruto and bruto.strip() else []

    if not valores:  # a tela de abrir chamado não pede mais os campos extras: nenhum é exigido
        return None

    if campo.tipo == TipoCampo.LISTA:
        opcoes = campo.lista_opcoes
        for v in valores:
            if v not in opcoes:
                raise RegraViolada(f"'{v}' não é uma opção do campo '{campo.nome}'.")
    elif campo.tipo == TipoCampo.NUMERO:
        if not re.fullmatch(r"-?\d+([.,]\d+)?", valores[0]):
            raise RegraViolada(f"O campo '{campo.nome}' aceita só números.")
    elif campo.tipo == TipoCampo.DATA:
        try:
            date.fromisoformat(valores[0])
        except ValueError:
            raise RegraViolada(f"Data inválida no campo '{campo.nome}' (use AAAA-MM-DD).") from None
    elif len(valores[0]) > 4000:
        raise RegraViolada(f"O campo '{campo.nome}' passou de 4000 caracteres.")
    return "\n".join(valores)


def _gravar_campos_extras(chamado: Chamado, ac: AutoCategoria | None, respostas: dict[int, str | list[str]]) -> None:
    campos = {c.id: c for c in ac.campos_ativos} if ac else {}
    desconhecidos = set(respostas) - set(campos)
    if desconhecidos:
        raise RegraViolada(f"Campo(s) extra(s) que não pertencem ao assunto: {sorted(desconhecidos)}.")
    for campo in campos.values():
        valor = _valor_campo(campo, respostas.get(campo.id))
        if valor is not None:
            chamado.campos_extras.append(ChamadoCampoExtra(campo=campo, valor=valor))


def respostas_campos_extras(chamado: Chamado) -> list[dict]:
    """Respostas na ordem do formulário do assunto."""
    ordem = {v.campo_extra_id: v.ordem for v in chamado.auto_categoria.campos} if chamado.auto_categoria else {}
    respostas = sorted(chamado.campos_extras, key=lambda r: (ordem.get(r.campo_extra_id, 999), r.campo_extra_id))
    return [{"id": r.campo_extra_id, "nome": r.campo.nome, "valor": r.valor} for r in respostas]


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

    # assunto livre: o solicitante pode dizer a área que resolve (escolhida no Criar Chamado)
    if ac is None and not operador and dados.grupo_id is not None:
        grupo = _buscar(db, Grupo, dados.grupo_id, "Grupo")
        if not grupo.ativo:
            raise RegraViolada("Esta área não está mais disponível.")
        chamado.grupo_id = grupo.id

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

    _gravar_campos_extras(chamado, ac, dados.campos_extras)
    sla_servico.iniciar(db, chamado)

    db.add(chamado)
    db.flush()
    registrar_log(db, chamado, usuario, "CRIADO", codigo=chamado.codigo, canal=canal.nome,
                  grupo_id=chamado.grupo_id, prioridade_id=chamado.prioridade_id)
    notificacoes.chamado_aberto(db, chamado, usuario)
    from app.services import aprovacoes  # (import aqui: aprovacoes usa este módulo)
    aprovacoes.pedir_na_abertura(db, chamado, usuario)
    db.commit()
    return chamado


# ---------------------------------------------------------------------------
# Interagir (responder, mudar status, transferir, finalizar...)
# ---------------------------------------------------------------------------

def registrar_interacao(db: Session, chamado: Chamado, dados: InteracaoCriar, usuario: Usuario,
                        confirmar: bool = True) -> Interacao:
    """``confirmar=False`` deixa a gravação (commit) para quem chama, para juntar com outras escritas."""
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
    if frase and frase.usuario_id != usuario.id:
        raise RegraViolada("Frase pronta não encontrada.")  # frases são individuais
    if frase and not texto:
        texto = frase.texto

    if not texto and all(v is None for v in acoes_de_operador):
        raise RegraViolada("Nada a registrar: escreva uma mensagem ou escolha uma ação.")

    # resposta do operador ao solicitante sempre diz em que pé o chamado fica (pode ser o mesmo status)
    transferindo = dados.transferir_grupo_id is not None or dados.transferir_operador_id is not None
    if operador and dados.publica and texto and dados.status_id is None and not transferindo:
        raise RegraViolada("Escolha o status para responder o chamado.")

    novo_status = _buscar(db, Status, dados.status_id, "Status")
    if encerrado and (novo_status is None or novo_status.situacao in ENCERRADOS):
        raise RegraViolada("Chamado encerrado: para registrar algo, reabra mudando para um status aberto.")

    # "Aguardando Aprovação" na resposta: precisa dizer quem aprova (se ainda não há pedido em andamento)
    from app.services import aprovacoes  # (import aqui: aprovacoes usa este módulo)
    aprovadores = None
    if operador and novo_status is not None and novo_status.nome == aprovacoes.STATUS_AGUARDANDO:
        if not aprovacoes.pendentes(chamado):
            aprovadores = aprovacoes.validar_aprovadores(db, dados.aprovadores_ids or [], usuario)
    elif dados.aprovadores_ids:
        raise RegraViolada(f"Quem aprova só é informado com o status '{aprovacoes.STATUS_AGUARDANDO}'.")

    _buscar(db, FormaAtendimento, dados.forma_atendimento_id, "Forma de atendimento")
    interacao = Interacao(
        chamado=chamado, autor=usuario, texto=texto, publica=dados.publica,
        forma_atendimento_id=dados.forma_atendimento_id, minutos_gastos=dados.minutos_gastos,
        frase_pronta_id=dados.frase_pronta_id, protocolo_terceiro=dados.protocolo_terceiro,
    )
    agora = agora_utc()

    # --- status ---
    anterior = None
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
        sla_servico.mudou_status(db, chamado, anterior.situacao, novo_status.situacao, agora)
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
    if aprovadores:
        aprovacoes.pedir_na_resposta(db, chamado, aprovadores, dados.aprovacao_sequencial, usuario)
    notificacoes.interacao(db, chamado, interacao, usuario, operador=operador, status_anterior=anterior)
    if confirmar:
        db.commit()
    else:
        db.flush()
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
    notificacoes.assumido(db, chamado, usuario, chamado.operador)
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
            sla_servico.trocar_prioridade(db, chamado, agora_utc())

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
    notificacoes.mencionados(db, chamado, usuario, mencionados)
    db.commit()
    return comentario


# ---------------------------------------------------------------------------
# Agenda
# ---------------------------------------------------------------------------

STATUS_AGENDAMENTO = "Agendamento"
DIAS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]


def quando(inicio: datetime, fim: datetime | None) -> str:
    """Ex.: "qui, 18/12 das 14:00 às 15:30" (horário de Brasília)."""
    i = sla_servico._local(inicio)
    texto = f"{DIAS[i.weekday()]}, {i:%d/%m}"
    if fim is None:
        return f"{texto} às {i:%H:%M}"
    f = sla_servico._local(fim)
    if f.date() == i.date():
        return f"{texto} das {i:%H:%M} às {f:%H:%M}"
    return f"{texto} {i:%H:%M} até {DIAS[f.weekday()]}, {f:%d/%m} {f:%H:%M}"


def agendar(db: Session, chamado: Chamado, dados: AgendamentoCriar, usuario: Usuario) -> Interacao:
    """Marca (ou remarca) a data do atendimento. Fica registrado na conversa."""
    inicio, fim = _utc(dados.inicio), _utc(dados.fim)
    if chamado.status.situacao in ENCERRADOS:
        raise RegraViolada("Chamado encerrado não pode ser agendado.")
    status_id = chamado.status_id
    if dados.mudar_status:
        st = db.scalar(select(Status).where(Status.nome == STATUS_AGENDAMENTO, Status.ativo.is_(True)))
        if st is None:
            raise RegraViolada(f"Status '{STATUS_AGENDAMENTO}' não cadastrado ou inativo.")
        status_id = st.id
    verbo = "remarcado" if chamado.agendamento_inicio else "agendado"
    texto = f"Atendimento {verbo} para {quando(inicio, fim)}."
    if dados.observacao:
        texto += f"\n{dados.observacao}"
    return registrar_interacao(db, chamado, InteracaoCriar(
        texto=texto, publica=dados.avisar_solicitante, status_id=status_id,
        agendamento_inicio=inicio, agendamento_fim=fim,
    ), usuario)


def desagendar(db: Session, chamado: Chamado, dados: Desagendar, usuario: Usuario) -> Interacao:
    if chamado.agendamento_inicio is None:
        raise RegraViolada("Este chamado não tem agendamento.")
    anterior = quando(chamado.agendamento_inicio, chamado.agendamento_fim)
    registrar_log(db, chamado, usuario, "AGENDAMENTO_CANCELADO", inicio=chamado.agendamento_inicio,
                  fim=chamado.agendamento_fim)
    chamado.agendamento_inicio = chamado.agendamento_fim = None
    texto = f"Agendamento de {anterior} desmarcado."
    if dados.motivo:
        texto += f"\n{dados.motivo}"
    # continua no status em que está; o operador muda na resposta se precisar
    return registrar_interacao(db, chamado, InteracaoCriar(
        texto=texto, publica=dados.avisar_solicitante, status_id=chamado.status_id), usuario)
