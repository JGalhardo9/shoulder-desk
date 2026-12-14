"""Carga inicial do modo sem banco (SQLite).

Os cadastros espelham database/002_seed.sql: se mudar um, mude o outro.
Unidades, usuários e auto-categorias são fictícios, só para testes.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AutoCategoria,
    Canal,
    Catalogo,
    Categoria,
    Causa,
    FrasePronta,
    Grupo,
    MatrizPrioridade,
    Nivel,
    Perfil,
    Prioridade,
    SituacaoStatus,
    Status,
    SubCategoria,
    Tipo,
    TipoOcorrencia,
    Unidade,
    Usuario,
)

A, P, F, C = SituacaoStatus.ABERTO, SituacaoStatus.PAUSADO, SituacaoStatus.FINALIZADO, SituacaoStatus.CANCELADO
BAIXA, MEDIA, ALTA = Nivel.BAIXA, Nivel.MEDIA, Nivel.ALTA

STATUS = [
    # nome, situação, inicial, frase padrão
    ("Aguardando Atendimento", A, True, None),
    ("Andamento", A, False, "Chamado em Andamento"),
    ("Pendente", A, False, "Chamado Pendente"),
    ("Transferência", A, False, None),
    ("Agendamento", P, False, None),
    ("Aguardando Aprovação", P, False, None),
    ("Aguardando Cliente", P, False, None),
    ("Aguardando Terceiros", P, False, None),
    ("Resolvido", F, False, "Chamado Finalizado com Sucesso"),
    ("Cancelado", C, False, "Chamado Cancelado"),
]

PRIORIDADES = [(1, "Crítica", "#D32F2F"), (2, "Alta", "#F57C00"), (3, "Média", "#FBC02D"),
               (4, "Baixa", "#1976D2"), (5, "Planejada", "#757575")]

# (impacto, urgência) -> prioridade  (padrão ITIL)
MATRIZ = {
    (ALTA, ALTA): 1,
    (ALTA, MEDIA): 2, (MEDIA, ALTA): 2,
    (ALTA, BAIXA): 3, (MEDIA, MEDIA): 3, (BAIXA, ALTA): 3,
    (MEDIA, BAIXA): 4, (BAIXA, MEDIA): 4,
    (BAIXA, BAIXA): 5,
}

CANAIS = ["Portal do Solicitante", "Email", "WhatsApp", "Telefone", "Internamente"]
TIPOS_OCORRENCIA = ["Requisição de Serviço", "Requisição de Acesso", "Incidente", "Problema", "Tarefa", "Informação"]
CAUSAS = ["Melhoria", "Sem ação do TI", "Esclarecimento de Dúvidas", "Falha Sistêmica", "Falha Operacional"]
CATEGORIAS = ["Backlog", "ChatBot", "DÚVIDAS", "INTEGRAÇÕES", "RH - Comissões", "RH - Folha de Pagamento",
              "RH - Saúde e Segurança", "TI - PAROU DE FUNCIONAR", "TI - PRECISO ALGO NOVO"]
# lista parcial (só as que apareceram no levantamento) — completar na parte 9
SUB_CATEGORIAS = [
    ("Backlog", "Zendesk"),
    ("ChatBot", "Desligamento dúvidas"), ("ChatBot", "Dúvidas"), ("ChatBot", "RH - Desligamento"),
    ("ChatBot", "RH - Desligamento dúvidas"), ("ChatBot", "RH - Desligamento homologação"),
    ("ChatBot", "RH - Outras Dúvidas"),
    ("DÚVIDAS", "AÇÕES MKT VENDAS"), ("DÚVIDAS", "B2C"), ("DÚVIDAS", "BI"), ("DÚVIDAS", "BPM"),
    ("DÚVIDAS", "COMPUTADOR E PERIFÉRICOS"),
]
# lista parcial — completar na parte 9
TIPOS = ["NOVA VERSÃO TESTES", "PERDA DE ACESSO", "INFORMAÇÃO NÃO PROCEDE", "ALTERAÇÃO", "MELHORIAS",
         "CAIXAS ON-LINE", "NEGÓCIOS", "REMOÇÃO DE ATIVOS", "GMAIL", "WAKE", "WORKVIVO", "ACADEMIA SHOULDER"]
GRUPOS = ["Sistemas", "Negócios", "Redes Lojas", "Engenharia de Dados"]
CATALOGOS = ["Lojas", "Sistemas"]


def carregar(db: Session) -> bool:
    """Carrega os dados iniciais se o banco estiver vazio. Retorna True se carregou."""
    if db.scalar(select(Status.id).limit(1)) is not None:
        return False

    # ---- espelho do 002_seed.sql ----
    db.add_all(
        Status(nome=n, situacao=s, inicial=i, frase_padrao=f, ordem=ordem)
        for ordem, (n, s, i, f) in enumerate(STATUS, start=1)
    )
    db.add_all(Prioridade(id=i, nome=n, cor=c) for i, n, c in PRIORIDADES)
    db.flush()
    db.add_all(MatrizPrioridade(impacto=i, urgencia=u, prioridade_id=p) for (i, u), p in MATRIZ.items())

    db.add_all(Canal(nome=n) for n in CANAIS)
    tipos_ocorrencia = {n: TipoOcorrencia(nome=n) for n in TIPOS_OCORRENCIA}
    db.add_all(tipos_ocorrencia.values())
    db.add_all(Causa(nome=n) for n in CAUSAS)

    categorias = {n: Categoria(nome=n) for n in CATEGORIAS}
    db.add_all(categorias.values())
    db.add_all(SubCategoria(categoria=categorias[c], nome=s) for c, s in SUB_CATEGORIAS)

    tipos = {n: Tipo(nome=n) for n in TIPOS}
    db.add_all(tipos.values())
    grupos = {n: Grupo(nome=n) for n in GRUPOS}
    db.add_all(grupos.values())
    catalogos = {n: Catalogo(nome=n) for n in CATALOGOS}
    db.add_all(catalogos.values())

    # ---- dados fictícios só para testes ----
    loja = Unidade(codigo="001", nome="Loja Teste 01", marca="Shoulder", email="loja01@exemplo.com")
    escritorio = Unidade(codigo="900", nome="Escritório Teste", marca="Shoulder")
    operador = Usuario(nome="Operador Teste", email="operador@exemplo.com", perfil=Perfil.OPERADOR,
                       unidade=escritorio, grupos=[grupos["Sistemas"]])
    db.add_all([
        loja,
        escritorio,
        Usuario(nome="Admin Teste", email="admin@exemplo.com", perfil=Perfil.ADMINISTRADOR, unidade=escritorio),
        operador,
        Usuario(nome="Loja Teste 01", email="loja01@exemplo.com", perfil=Perfil.SOLICITANTE, unidade=loja),
    ])

    db.add_all([
        AutoCategoria(
            assunto="TI - PRECISO ALGO NOVO - LINX RETAGUARDA - NOVA VERSÃO TESTES",
            grupo=grupos["Sistemas"], tipo_ocorrencia=tipos_ocorrencia["Requisição de Serviço"],
            categoria=categorias["TI - PRECISO ALGO NOVO"], tipo=tipos["NOVA VERSÃO TESTES"],
            impacto=BAIXA, urgencia=MEDIA, catalogos=[catalogos["Sistemas"]],
        ),
        AutoCategoria(
            assunto="TI - PAROU DE FUNCIONAR - CAIXAS ON-LINE",
            grupo=grupos["Redes Lojas"], tipo_ocorrencia=tipos_ocorrencia["Incidente"],
            categoria=categorias["TI - PAROU DE FUNCIONAR"], tipo=tipos["CAIXAS ON-LINE"],
            impacto=ALTA, urgencia=ALTA, catalogos=[catalogos["Lojas"]],
            descricao="Informe o número do caixa e, se possível, envie um print do erro.",
        ),
    ])
    db.add(FrasePronta(
        nome="Aguardando resposta do solicitante",
        texto="Olá! Estamos aguardando o seu retorno para dar continuidade ao atendimento.",
    ))

    db.commit()
    return True
