"""Chamado e tudo que acontece nele. Datas sempre em UTC."""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import DECIMAL, Boolean, FetchedValue, ForeignKey, Integer, SmallInteger, String, Unicode, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, CharEnum, DataHora, IdLongo, RowVersion, TextoLongo, TinyInt, agora_utc
from app.models.catalogo import AutoCategoria, CampoExtra
from app.models.classificacao import (
    Canal,
    Categoria,
    Causa,
    Prioridade,
    Sla,
    Status,
    SubCategoria,
    Tipo,
    TipoOcorrencia,
)
from app.models.enums import DecisaoAprovacao, Nivel
from app.models.estrutura import Grupo, Terceiro, Unidade, Usuario


class ChamadoSequencia(Base):
    """Contador anual do código MMAA-NNNNNN."""

    ano: Mapped[int] = mapped_column(SmallInteger, primary_key=True, autoincrement=False)
    ultimo: Mapped[int] = mapped_column(Integer)


class Chamado(Base):
    id: Mapped[int] = mapped_column(primary_key=True)
    codigo: Mapped[str] = mapped_column(String(15), unique=True)  # MMAA-NNNNNN

    # quem pediu
    solicitante_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"))
    unidade_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Unidade.id"))
    canal_id: Mapped[int] = mapped_column(ForeignKey("desk.Canal.id"))
    aberto_por_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"))  # operador pode abrir em nome de alguém

    # o quê
    assunto: Mapped[str] = mapped_column(Unicode(300))
    descricao: Mapped[str] = mapped_column(TextoLongo)
    auto_categoria_id: Mapped[int | None] = mapped_column(ForeignKey("desk.AutoCategoria.id"))
    tipo_ocorrencia_id: Mapped[int | None] = mapped_column(ForeignKey("desk.TipoOcorrencia.id"))
    categoria_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Categoria.id"))
    sub_categoria_id: Mapped[int | None] = mapped_column(ForeignKey("desk.SubCategoria.id"))
    tipo_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Tipo.id"))

    # prioridade
    impacto: Mapped[int] = mapped_column(TinyInt, default=Nivel.BAIXA)
    urgencia: Mapped[int] = mapped_column(TinyInt, default=Nivel.BAIXA)
    prioridade_id: Mapped[int] = mapped_column(TinyInt, ForeignKey("desk.Prioridade.id"))

    # situação e responsável
    status_id: Mapped[int] = mapped_column(ForeignKey("desk.Status.id"))
    grupo_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Grupo.id"))  # None = sem classificação
    operador_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Usuario.id"))  # None = na fila
    terceiro_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Terceiro.id"))
    chamado_pai_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Chamado.id"))
    causa_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Causa.id"))
    resolvido_primeiro_contato: Mapped[bool] = mapped_column(Boolean, default=False)

    # SLA
    sla_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Sla.id"))
    sla_expira_em: Mapped[datetime | None] = mapped_column(DataHora)  # prazo do chamado (None enquanto pausado)
    sla_violado: Mapped[bool] = mapped_column(Boolean, default=False)
    # pausa: status "pausado" ou chamado encerrado. O tempo pausado (em minutos úteis) empurra os prazos.
    sla_pausado_em: Mapped[datetime | None] = mapped_column(DataHora)
    sla_minutos_pausado: Mapped[int] = mapped_column(Integer, default=0)
    sla_avisado: Mapped[bool] = mapped_column(Boolean, default=False)  # aviso de "vence em breve" já enviado

    # agenda
    agendamento_inicio: Mapped[datetime | None] = mapped_column(DataHora)
    agendamento_fim: Mapped[datetime | None] = mapped_column(DataHora)

    # datas
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)
    atualizado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc, onupdate=agora_utc)
    primeiro_atendimento_em: Mapped[datetime | None] = mapped_column(DataHora)
    resolvido_em: Mapped[datetime | None] = mapped_column(DataHora)
    cancelado_em: Mapped[datetime | None] = mapped_column(DataHora)

    # Controle de concorrência: o banco gera o valor (rowversion no SQL Server).
    # O server_default só vale para o SQLite (o SQL Server é criado pelos scripts).
    versao: Mapped[bytes] = mapped_column(
        RowVersion, server_default=text("(randomblob(8))"), server_onupdate=FetchedValue()
    )

    solicitante: Mapped[Usuario] = relationship(foreign_keys=[solicitante_id])
    aberto_por: Mapped[Usuario] = relationship(foreign_keys=[aberto_por_id])
    operador: Mapped[Usuario | None] = relationship(foreign_keys=[operador_id])
    unidade: Mapped[Unidade | None] = relationship()
    canal: Mapped[Canal] = relationship()
    auto_categoria: Mapped[AutoCategoria | None] = relationship()
    tipo_ocorrencia: Mapped[TipoOcorrencia | None] = relationship()
    categoria: Mapped[Categoria | None] = relationship()
    sub_categoria: Mapped[SubCategoria | None] = relationship()
    tipo: Mapped[Tipo | None] = relationship()
    prioridade: Mapped[Prioridade] = relationship()
    status: Mapped[Status] = relationship()
    grupo: Mapped[Grupo | None] = relationship()
    terceiro: Mapped[Terceiro | None] = relationship()
    causa: Mapped[Causa | None] = relationship()
    sla: Mapped[Sla | None] = relationship()
    chamado_pai: Mapped["Chamado | None"] = relationship(remote_side=[id], back_populates="filhos")
    filhos: Mapped[list["Chamado"]] = relationship(back_populates="chamado_pai")

    interacoes: Mapped[list["Interacao"]] = relationship(back_populates="chamado", order_by="Interacao.criado_em.desc()")
    comentarios: Mapped[list["Comentario"]] = relationship(back_populates="chamado")
    anexos: Mapped[list["Anexo"]] = relationship(back_populates="chamado")
    aprovacoes: Mapped[list["Aprovacao"]] = relationship(back_populates="chamado", order_by="Aprovacao.ordem")
    logs: Mapped[list["ChamadoLog"]] = relationship(back_populates="chamado")
    campos_extras: Mapped[list["ChamadoCampoExtra"]] = relationship(back_populates="chamado")
    # etiquetas internas (só operadores veem); quem grava usa ChamadoTag
    tags: Mapped[list["Tag"]] = relationship(secondary="desk.ChamadoTag", order_by="Tag.nome", viewonly=True)


class ChamadoCampoExtra(Base):
    """Resposta a um campo extra, dada ao abrir o chamado."""

    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"), primary_key=True, autoincrement=False)
    campo_extra_id: Mapped[int] = mapped_column(ForeignKey("desk.CampoExtra.id"), primary_key=True, autoincrement=False)
    valor: Mapped[str] = mapped_column(TextoLongo)  # lista múltipla: uma opção por linha

    chamado: Mapped[Chamado] = relationship(back_populates="campos_extras")
    campo: Mapped[CampoExtra] = relationship()


class Interacao(Base):
    """Uma ação na timeline do chamado. publica=True aparece para o solicitante."""

    id: Mapped[int] = mapped_column(IdLongo, primary_key=True)
    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"))
    autor_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"))
    canal_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Canal.id"))
    texto: Mapped[str | None] = mapped_column(TextoLongo)
    publica: Mapped[bool] = mapped_column(Boolean, default=True)

    status_anterior_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Status.id"))
    status_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Status.id"))
    forma_atendimento_id: Mapped[int | None] = mapped_column(ForeignKey("desk.FormaAtendimento.id"))
    causa_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Causa.id"))
    transferido_grupo_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Grupo.id"))
    transferido_operador_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Usuario.id"))
    terceiro_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Terceiro.id"))
    protocolo_terceiro: Mapped[str | None] = mapped_column(Unicode(100))
    frase_pronta_id: Mapped[int | None] = mapped_column(ForeignKey("desk.FrasePronta.id"))
    minutos_gastos: Mapped[int | None] = mapped_column(Integer)

    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)

    chamado: Mapped[Chamado] = relationship(back_populates="interacoes")
    autor: Mapped[Usuario] = relationship(foreign_keys=[autor_id])
    status_anterior: Mapped[Status | None] = relationship(foreign_keys=[status_anterior_id])
    status: Mapped[Status | None] = relationship(foreign_keys=[status_id])
    transferido_grupo: Mapped[Grupo | None] = relationship()
    transferido_operador: Mapped[Usuario | None] = relationship(foreign_keys=[transferido_operador_id])
    anexos: Mapped[list["Anexo"]] = relationship(back_populates="interacao")


class Comentario(Base):
    """Comentário interno entre operadores. Nunca aparece ao solicitante."""

    id: Mapped[int] = mapped_column(IdLongo, primary_key=True)
    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"))
    autor_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"))
    texto: Mapped[str] = mapped_column(TextoLongo)
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)

    chamado: Mapped[Chamado] = relationship(back_populates="comentarios")
    autor: Mapped[Usuario] = relationship()
    mencionados: Mapped[list[Usuario]] = relationship(secondary="desk.ComentarioMencao")


class ComentarioMencao(Base):
    comentario_id: Mapped[int] = mapped_column(
        IdLongo, ForeignKey("desk.Comentario.id"), primary_key=True, autoincrement=False
    )
    usuario_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"), primary_key=True, autoincrement=False)


class Anexo(Base):
    """Arquivo anexado. O conteúdo fica fora do banco; aqui só o caminho."""

    TAMANHO_MAXIMO_BYTES = 20 * 1024 * 1024

    id: Mapped[int] = mapped_column(IdLongo, primary_key=True)
    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"))
    interacao_id: Mapped[int | None] = mapped_column(IdLongo, ForeignKey("desk.Interacao.id"))
    nome_arquivo: Mapped[str] = mapped_column(Unicode(260))
    caminho: Mapped[str] = mapped_column(Unicode(500))
    content_type: Mapped[str] = mapped_column(String(150))
    tamanho_bytes: Mapped[int] = mapped_column(IdLongo)
    enviado_por_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"))
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)

    chamado: Mapped[Chamado] = relationship(back_populates="anexos")
    interacao: Mapped[Interacao | None] = relationship(back_populates="anexos")
    enviado_por: Mapped[Usuario] = relationship()


class Aprovacao(Base):
    id: Mapped[int] = mapped_column(primary_key=True)
    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"))
    aprovador_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"))
    ordem: Mapped[int] = mapped_column(TinyInt, default=1)
    decisao: Mapped[DecisaoAprovacao | None] = mapped_column(CharEnum(DecisaoAprovacao))  # None = pendente
    justificativa: Mapped[str | None] = mapped_column(Unicode(1000))
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)
    decidido_em: Mapped[datetime | None] = mapped_column(DataHora)

    chamado: Mapped[Chamado] = relationship(back_populates="aprovacoes")
    aprovador: Mapped[Usuario] = relationship()


class ChamadoLog(Base):
    """Auditoria de alterações do chamado (aba "Log")."""

    id: Mapped[int] = mapped_column(IdLongo, primary_key=True)
    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"))
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Usuario.id"))  # None = sistema
    acao: Mapped[str] = mapped_column(String(50))  # CRIADO, STATUS, TRANSFERENCIA, SLA_VIOLADO...
    detalhe: Mapped[str | None] = mapped_column(TextoLongo)  # JSON com antes/depois
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)

    chamado: Mapped[Chamado] = relationship(back_populates="logs")
    usuario: Mapped[Usuario | None] = relationship()


class Notificacao(Base):
    """Aviso para uma pessoa (o sino no topo): resposta, transferência, menção, SLA vencido..."""

    id: Mapped[int] = mapped_column(IdLongo, primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"))  # quem recebe
    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"))
    autor_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Usuario.id"))  # None = sistema
    tipo: Mapped[str] = mapped_column(String(30))  # NOVO_CHAMADO, RESPOSTA, STATUS, TRANSFERENCIA...
    texto: Mapped[str] = mapped_column(Unicode(300))
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)
    lida_em: Mapped[datetime | None] = mapped_column(DataHora)
    visto_em: Mapped[datetime | None] = mapped_column(DataHora)  # apareceu no sino aberto (apaga a bolinha)

    chamado: Mapped[Chamado] = relationship()
    autor: Mapped[Usuario | None] = relationship(foreign_keys=[autor_id])


class SugestaoIa(Base):
    """Sugestão de solução gerada pela IA para o operador (protótipo). Nunca vai para o solicitante."""

    id: Mapped[int] = mapped_column(IdLongo, primary_key=True)
    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"))
    solicitada_por_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"))
    modelo: Mapped[str] = mapped_column(String(50))
    conteudo: Mapped[str] = mapped_column(TextoLongo)  # JSON: causa, passos, resposta, confiança, chamados base
    consultas: Mapped[int] = mapped_column(Integer, default=0)  # quantas consultas ao banco a IA fez
    tokens_entrada: Mapped[int] = mapped_column(Integer, default=0)
    tokens_saida: Mapped[int] = mapped_column(Integer, default=0)
    custo_usd: Mapped[Decimal] = mapped_column(DECIMAL(10, 4), default=Decimal(0))  # estimativa
    util: Mapped[bool | None] = mapped_column(Boolean)  # avaliação do operador: None = não avaliou
    avaliada_em: Mapped[datetime | None] = mapped_column(DataHora)
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)

    chamado: Mapped[Chamado] = relationship()


class TarefaAgendada(Base):
    """Ação automática por tempo sobre chamados parados num status (ex.: fechar chamados em espera
    há X dias, lembrar a equipe). Roda a cada ``intervalo_minutos`` ou na hora, pelo administrador."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(150))
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)
    acao: Mapped[str] = mapped_column(String(20))  # FECHAR | LEMBRETE
    # quais chamados: neste status, sem movimentação há X dias (e, se informado, neste grupo)
    status_id: Mapped[int] = mapped_column(ForeignKey("desk.Status.id"))
    grupo_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Grupo.id"))
    dias_parado: Mapped[int] = mapped_column(Integer)
    # FECHAR: muda para este status (finalizado/cancelado); finalizado exige a causa
    status_destino_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Status.id"))
    causa_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Causa.id"))
    mensagem: Mapped[str | None] = mapped_column(Unicode(500))  # resposta ao solicitante (FECHAR) ou texto do aviso (LEMBRETE)
    limite_por_execucao: Mapped[int] = mapped_column(Integer, default=50)
    intervalo_minutos: Mapped[int] = mapped_column(Integer, default=60)
    proxima_execucao_em: Mapped[datetime | None] = mapped_column(DataHora)
    executando_ate: Mapped[datetime | None] = mapped_column(DataHora)  # reserva: alguém está rodando a tarefa
    ultima_execucao_em: Mapped[datetime | None] = mapped_column(DataHora)
    ultima_quantidade: Mapped[int | None] = mapped_column(Integer)  # chamados tratados na última execução
    ultimo_erro: Mapped[str | None] = mapped_column(Unicode(500))
    criado_por_id: Mapped[int] = mapped_column(ForeignKey("desk.Usuario.id"))  # autor das respostas automáticas
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)

    status: Mapped[Status] = relationship(foreign_keys=[status_id])
    grupo: Mapped[Grupo | None] = relationship()
    status_destino: Mapped[Status | None] = relationship(foreign_keys=[status_destino_id])
    causa: Mapped[Causa | None] = relationship()
    criado_por: Mapped[Usuario] = relationship()


class TarefaAplicada(Base):
    """Chamado já tratado por uma tarefa (evita repetir o lembrete enquanto o chamado não é movimentado)."""

    id: Mapped[int] = mapped_column(IdLongo, primary_key=True)
    tarefa_id: Mapped[int] = mapped_column(ForeignKey("desk.TarefaAgendada.id"))
    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"))
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)


class Tag(Base):
    """Etiqueta interna para organizar chamados (só operadores veem e usam)."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(50), unique=True)
    cor: Mapped[str | None] = mapped_column(String(7))  # #RRGGBB
    ativo: Mapped[bool] = mapped_column(Boolean, default=True)


class VisaoSalva(Base):
    """Filtros da lista de chamados salvos com nome. ``usuario_id`` nulo = compartilhada (todos veem)."""

    id: Mapped[int] = mapped_column(primary_key=True)
    nome: Mapped[str] = mapped_column(Unicode(100))
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Usuario.id"))
    filtros: Mapped[str] = mapped_column(TextoLongo)  # JSON com os parâmetros de GET /chamados
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)


class ChamadoTag(Base):
    chamado_id: Mapped[int] = mapped_column(ForeignKey("desk.Chamado.id"), primary_key=True, autoincrement=False)
    tag_id: Mapped[int] = mapped_column(ForeignKey("desk.Tag.id"), primary_key=True, autoincrement=False)
    criado_por_id: Mapped[int | None] = mapped_column(ForeignKey("desk.Usuario.id"))
    criado_em: Mapped[datetime] = mapped_column(DataHora, default=agora_utc)
