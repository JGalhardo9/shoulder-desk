"""Carga inicial do modo sem banco (SQLite).

Os cadastros espelham database/002_seed.sql: se mudar um, mude o outro.
Unidades, usuários e auto-categorias são fictícios, só para testes.
"""

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auditoria import SEM_AUDITORIA

from app.models import (
    Expediente,
    Feriado,
    Sla,
    AutoCategoria,
    AutoCategoriaCampoExtra,
    CampoExtra,
    Canal,
    Catalogo,
    Categoria,
    Causa,
    FrasePronta,
    Grupo,
    Setor,
    MatrizPrioridade,
    Nivel,
    Perfil,
    Prioridade,
    SituacaoStatus,
    Status,
    SubCategoria,
    Tipo,
    TipoCampo,
    TipoOcorrencia,
    Unidade,
    Usuario,
)

A, P, F, C = SituacaoStatus.ABERTO, SituacaoStatus.PAUSADO, SituacaoStatus.FINALIZADO, SituacaoStatus.CANCELADO
BAIXA, MEDIA, ALTA = Nivel.BAIXA, Nivel.MEDIA, Nivel.ALTA
T, N, D, L = TipoCampo.TEXTO, TipoCampo.NUMERO, TipoCampo.DATA, TipoCampo.LISTA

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

# SLA por prioridade: (prioridade, nome, minutos úteis da abertura até a solução).
# Valores iniciais: ajustáveis na tela SLA (Cadastros).
SLAS = [
    (1, "SLA Crítica", 4 * 60),
    (2, "SLA Alta", 8 * 60),
    (3, "SLA Média", 10 * 60),
    (4, "SLA Baixa", 20 * 60),
    (5, "SLA Planejada", 50 * 60),
]
# Expediente: segunda a sexta, 08:00 às 18:00 (horário de Brasília)
EXPEDIENTE = [(dia, 8 * 60, 18 * 60) for dia in range(5)]
# Feriados nacionais 2026-2027 (os municipais/estaduais entram pela tela)
FERIADOS = [
    ("2026-01-01", "Confraternização Universal"), ("2026-04-03", "Sexta-feira Santa"),
    ("2026-04-21", "Tiradentes"), ("2026-05-01", "Dia do Trabalho"), ("2026-09-07", "Independência"),
    ("2026-10-12", "Nossa Senhora Aparecida"), ("2026-11-02", "Finados"),
    ("2026-11-15", "Proclamação da República"), ("2026-11-20", "Consciência Negra"), ("2026-12-25", "Natal"),
    ("2027-01-01", "Confraternização Universal"), ("2027-03-26", "Sexta-feira Santa"),
    ("2027-04-21", "Tiradentes"), ("2027-05-01", "Dia do Trabalho"), ("2027-09-07", "Independência"),
    ("2027-10-12", "Nossa Senhora Aparecida"), ("2027-11-02", "Finados"),
    ("2027-11-15", "Proclamação da República"), ("2027-11-20", "Consciência Negra"), ("2027-12-25", "Natal"),
]

CANAIS = ["Portal do Solicitante", "Email", "WhatsApp", "Telefone", "Internamente"]
TIPOS_OCORRENCIA = ["Requisição de Serviço", "Requisição de Acesso", "Incidente", "Problema", "Tarefa", "Informação"]
CAUSAS = ["Melhoria", "Sem ação do TI", "Esclarecimento de Dúvidas", "Falha Sistêmica", "Falha Operacional"]
CATEGORIAS = ["Backlog", "ChatBot", "DÚVIDAS", "INTEGRAÇÕES", "RH - Comissões", "RH - Folha de Pagamento",
              "RH - Saúde e Segurança", "TI - PAROU DE FUNCIONAR", "TI - PRECISO ALGO NOVO", "CABINE FISCAL"]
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
GRUPOS = ["Sistemas", "Negócios", "Redes Lojas", "Engenharia de Dados", "Redes e Serviços", "Cabine Fiscal"]
CATALOGOS = ["Lojas", "Sistemas"]

# setores que atendem -> áreas (grupos). O solicitante escolhe setor, depois área, depois assunto.
SETORES = [
    ("TI", "Computadores, sistemas, redes, acessos e dados.", "computador",
     ["Sistemas", "Engenharia de Dados", "Redes e Serviços", "Redes Lojas", "Suporte Lojas", "Digital", "Negócios"]),
    ("Fiscal", "Notas fiscais, documentos e faturamento.", "recibo", ["Cabine Fiscal"]),
    ("Gente e Gestão", "Folha de pagamento, benefícios, admissão e desligamento.", "pessoas", ["Gente e Gestão"]),
]
# o que cada área resolve (aparece no Criar Chamado)
DESCRICAO_GRUPOS = {
    "Sistemas": "Linx Retaguarda, RM/TOTVS, PLM, WMS e franquias.",
    "Engenharia de Dados": "BI, BPM, relatórios e integração de dados.",
    "Redes e Serviços": "Computador, impressora, e-mail, internet, celular e acessos do escritório.",
    "Redes Lojas": "Rede, equipamentos, celular e telefone das lojas.",
    "Suporte Lojas": "Linx Lojas, NFC-e e ações de vendas no dia a dia da loja.",
    "Digital": "B2B, B2C, VTEX e sellers.",
    "Negócios": "Caixas on-line.",
    "Cabine Fiscal": "Entrega de documentos, faturamento e notas.",
}


ICONE_GRUPOS = {
    "Sistemas": "codigo",
    "Engenharia de Dados": "dados",
    "Redes e Serviços": "rede",
    "Redes Lojas": "wifi",
    "Suporte Lojas": "atendimento",
    "Digital": "digital",
    "Negócios": "grafico",
    "Cabine Fiscal": "recibo",
    "Gente e Gestão": "pessoas",
}


def garantir_icones_grupos(db: Session) -> bool:
    """Dá a imagem inicial às equipes que ainda não têm (bancos de antes dos ícones de equipe)."""
    db.info[SEM_AUDITORIA] = True  # carga inicial não é alteração de ninguém
    mudou = False
    for g in db.scalars(select(Grupo).where(Grupo.icone.is_(None), Grupo.nome.in_(ICONE_GRUPOS))):
        g.icone = ICONE_GRUPOS[g.nome]
        mudou = True
    return mudou


def garantir_sla(db: Session) -> bool:
    """Cadastra SLA, expediente e feriados iniciais se ainda não houver (bancos criados antes da parte 10)."""
    db.info[SEM_AUDITORIA] = True  # carga inicial não é alteração de ninguém
    carregou = False
    if db.scalar(select(Sla.id).limit(1)) is None:
        db.add_all(Sla(prioridade_id=p, nome=n, minutos=m) for p, n, m in SLAS)
        carregou = True
    if db.scalar(select(Expediente.dia_semana).limit(1)) is None:
        db.add_all(Expediente(dia_semana=d, inicio=i, fim=f) for d, i, f in EXPEDIENTE)
        carregou = True
    if db.scalar(select(Feriado.id).limit(1)) is None:
        db.add_all(Feriado(data=date.fromisoformat(d), nome=n) for d, n in FERIADOS)
        carregou = True
    return carregou


def garantir_setores(db: Session) -> bool:
    """Cadastra os setores iniciais e liga as áreas (grupos) a eles, se ainda não houver setor."""
    db.info[SEM_AUDITORIA] = True  # carga inicial não é alteração de ninguém
    if db.scalar(select(Setor.id).limit(1)) is not None:
        return False
    grupos = {g.nome: g for g in db.scalars(select(Grupo))}
    for ordem, (nome, descricao, icone, areas) in enumerate(SETORES, start=1):
        setor = Setor(nome=nome, descricao=descricao, icone=icone, ordem=ordem)
        db.add(setor)
        for area in areas:
            if area in grupos:
                grupos[area].setor = setor
    for nome, descricao in DESCRICAO_GRUPOS.items():
        if nome in grupos and not grupos[nome].descricao:
            grupos[nome].descricao = descricao
    return True


def carregar(db: Session) -> bool:
    """Carrega os dados iniciais se o banco estiver vazio. Retorna True se carregou."""
    db.info[SEM_AUDITORIA] = True  # carga inicial não é alteração de ninguém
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
    garantir_sla(db)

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
    db.flush()
    garantir_setores(db)
    garantir_icones_grupos(db)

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
    # campos extras iguais aos do Desk (formulário do portal)
    def campo(nome, tipo=T, opcoes=None, **extra):
        return CampoExtra(nome=nome, tipo=tipo, opcoes="\n".join(opcoes) if opcoes else None, **extra)

    departamentos = ["Loja", "Comercial", "Contabil", "Criação", "Estilo", "Marketing", "Compras Tecidos",
                     "Suprimentos", "Financeiro", "Fiscal", "TI", "Diretoria", "PPCP", "Logistica", "Aviamento",
                     "ADM", "Planejamento", "Facilities", "CEX", "Ecommerce", "Showroom", "RH", "Juridico", "Corte",
                     "Produção", "Comex", "Visual Merchandising", "Qualidade", "Cabine Fiscal", "Expansão"]
    campos_ti = [campo("Nome do Solicitante"), campo("Nome Computador / Equipamento - Atual"),
                 campo("Departamento", L, departamentos), campo("Contato telefônico", N)]
    campos_compras = [
        campo("Data de Vencimento", D, ajuda="Inserir uma data superior a 3 dias."),
        campo("Nº da nota"),
        campo("Fornecedor"),
        campo("Informe a quantidade de documentos em anexo", N),
        campo("Solicitação (Compra/Risco)", L, ["Compra consumo", "Compra Ativo", "Projeto", "Risco Sacado"]),
        campo("Número do pedido"),
    ]
    campos_venda = [campo("Tipo de Solicitação - Faturamento", L,
                          ["Ativo", "Consumível", "Matéria Prima", "Produto Acabado", "Outros"], obrigatorio=True)]

    def com_campos(campos):
        return [AutoCategoriaCampoExtra(campo=c, ordem=i) for i, c in enumerate(campos, start=1)]

    cabine = dict(grupo=grupos["Cabine Fiscal"], tipo_ocorrencia=tipos_ocorrencia["Requisição de Serviço"],
                  categoria=categorias["CABINE FISCAL"], exige_anexo=True)
    db.add_all([
        AutoCategoria(
            assunto="TI - PRECISO ALGO NOVO - PROGRAMAS/SOFTWARE - INSTALAÇÃO / CONFIGURAÇÃO",
            grupo=grupos["Redes e Serviços"], tipo_ocorrencia=tipos_ocorrencia["Requisição de Serviço"],
            categoria=categorias["TI - PRECISO ALGO NOVO"], impacto=ALTA, urgencia=MEDIA,
            campos=com_campos(campos_ti),
        ),
        AutoCategoria(assunto="CABINE FISCAL - Entrega de Documentos - Compras", impacto=BAIXA, urgencia=MEDIA,
                      campos=com_campos(campos_compras), **cabine),
        AutoCategoria(assunto="CABINE FISCAL - Faturamento - Venda", impacto=BAIXA, urgencia=BAIXA,
                      campos=com_campos(campos_venda), **cabine),
    ])
    db.add(FrasePronta(
        usuario=operador,  # frases prontas são individuais: esta é do Operador Teste
        nome="Aguardando resposta do solicitante",
        texto="Olá! Estamos aguardando o seu retorno para dar continuidade ao atendimento.",
    ))

    db.commit()
    return True
