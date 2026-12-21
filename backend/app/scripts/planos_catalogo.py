"""Planos de reorganização dos assuntos, área por área (ver app/scripts/reorganizar_catalogo.py).

Regra geral: a pessoa escolhe a área; dentro dela os assuntos ficam agrupados pelo sistema ou
equipamento (a seção) e o nome diz o que aconteceu, em linguagem simples. "Parou de funcionar"
e "preciso algo novo" não aparecem no nome: isso já é o Tipo de Ocorrência.
"""

from app.models.enums import TipoCampo
from app.scripts.reorganizar_catalogo import Assunto as A
from app.scripts.reorganizar_catalogo import Campo, Plano

INC = "Incidente"
PROB = "Problema"
SERV = "Requisição de Serviço"
ACESSO = "Requisição de Acesso"

PD = "TI - PAROU DE FUNCIONAR - "
PN = "TI - PRECISO ALGO NOVO - "

# ---- perguntas (as que já existem no Desk são reaproveitadas pelo nome) ----
TELEFONE = Campo("Contato telefônico", TipoCampo.NUMERO)
COMPUTADOR = Campo("Nome Computador / Equipamento - Atual")
PEDIDO = Campo("Número do pedido")
QUEM = Campo("Quem precisa do acesso?", obrigatorio=True, ajuda="Nome e e-mail de cada pessoa.")
CAIXA = Campo("Número do caixa", ajuda="Como aparece no Linx (ex.: CX1).")
TELA_LINX = Campo("Qual tela ou rotina?", ajuda="Nome do menu ou número da rotina no Linx.")
PAINEL = Campo("Qual painel ou relatório?", obrigatorio=True, ajuda="Nome como aparece no BI ou no e-mail.")
FLUXO = Campo("Qual fluxo do BPM?", obrigatorio=True, ajuda="Nome do fluxo e, se tiver, o número da solicitação.")
CELULAR = Campo("Número da linha", ajuda="Com DDD.")

# =====================================================================================
_NEG = PN + "NEGÓCIOS (BI/BPM/PROC) - "

ENGENHARIA_DADOS = Plano("Engenharia de Dados", [
    # ---- BI ----
    A("BI", "Painel não abre ou dá erro", INC,
      "O painel fica carregando, mostra mensagem de erro ou não abre.",
      [PD + "BI - FALHA AO ABRIR", PD + "LOJAS-LINX E OUTROS - RELATÓRIOS DE BI"], [PAINEL, TELEFONE]),
    A("BI", "Dados desatualizados", PROB,
      "O painel não mostra os dados de hoje/ontem: a carga está atrasada.",
      [PD + "BI - CARGA ATRASADA +12h"], [PAINEL]),
    A("BI", "Número errado no painel", PROB,
      "Um valor do painel não bate com o sistema. Diga qual número, onde e o valor esperado.",
      [PD + "BI - INFORMAÇÃO NÃO PROCEDE"], [PAINEL]),
    A("BI", "Relatório por e-mail não chegou ou veio errado", INC,
      "Relatórios que chegam por e-mail (NPrinting / relatório gerencial).",
      [PD + "BI - NPRINTING", PD + "E-MAIL - RELATÓRIO GERENCIAL"], [PAINEL]),
    A("BI", "Acesso ao BI", ACESSO,
      "Liberar acesso para alguém ou recuperar um acesso perdido. Informe quem precisa e quais painéis.",
      [PN + "LIBERAR ACESSO - BI", PD + "ACESSO BI - PERDI ACESSO DE USO"], [PAINEL]),
    A("BI", "Novo painel ou melhoria em painel", SERV,
      "Criar um painel/relatório novo ou mudar um que já existe. Conte o objetivo e quem vai usar.",
      [_NEG + "NOVO BI", _NEG + "APRIMORAR BI EXISTENTE", _NEG + "RELATÓRIO GERENCIAL"]),
    # ---- BPM ----
    A("BPM", "Fluxo não abre ou trava no preenchimento", INC,
      "O fluxo dá erro ao abrir ou não deixa avançar/salvar.",
      [PD + "BPM - FALHA AO ABRIR", PD + "BPM - FALHA NO PREENCHIMENTO",
       PD + "BPM - FALHA AO ABRIR (BPM)", PD + "BPM - FALHA NO PREENCHIMENTO (BPM)",
       PD + "LOJAS-LINX E OUTROS - BPM"],
      [FLUXO, TELEFONE]),
    A("BPM", "Fluxo não chegou no destino", INC,
      "O fluxo foi enviado, mas quem deveria receber não recebeu.",
      [PD + "BPM - DESTINO NÃO RECEBE", PD + "BPM - DESTINO NÃO RECEBE (BPM)"], [FLUXO]),
    A("BPM", "Acesso ao BPM", ACESSO,
      "Liberar acesso a um fluxo. Informe quem precisa e qual fluxo.",
      [PN + "LIBERAR ACESSO - BPM"], [FLUXO]),
    A("BPM", "Novo fluxo ou melhoria em fluxo", SERV,
      "Criar um fluxo novo ou mudar um que já existe. Conte como o processo funciona hoje.",
      [_NEG + "NOVO BPM", _NEG + "APRIMORAR BPM EXISTENTE"]),
    # ---- Dados e processos ----
    A("Dados e processos", "Integração de dados com parceiros", SERV,
      "Enviar ou receber dados de um parceiro (fornecedor, marketplace, banco...).",
      [_NEG + "INTEGRAÇÃO DE DADOS COM PARCEIROS"]),
    A("Dados e processos", "Analisar melhoria de processo", SERV,
      "Quer melhorar um processo da sua área com dados ou automação? Descreva o processo.",
      [_NEG + "ANALISAR MELHORIA PROCESSO"]),
])

# =====================================================================================
_LX = PD + "LINX RETAGUARDA - "

SISTEMAS = Plano("Sistemas", [
    # ---- Linx Retaguarda (ERP) ----
    A("Linx Retaguarda", "Linx não abre", INC,
      "O Linx não abre ou não aceita o seu usuário. Se outras pessoas também estão sem acesso, diga quantas.",
      [_LX + "FALHA AO ABRIR MEU USUÁRIO", _LX + "FALHA AO ABRIR +D 3 USUÁRIOS"], [COMPUTADOR, TELEFONE]),
    A("Linx Retaguarda", "Erro em nota fiscal de entrada ou saída", INC,
      "Informe o número da nota e, se possível, envie um print do erro.",
      [_LX + "NOTA FISCAL ENTRADA", _LX + "NOTA FISCAL SAÍDA"], [Campo("Nº da nota")]),
    A("Linx Retaguarda", "Erro no faturamento", INC, None, [_LX + "FATURAMENTO COM ERRO"], [TELA_LINX]),
    A("Linx Retaguarda", "Erro em impostos ou obrigações fiscais", INC,
      "Apuração, exceção de impostos e obrigações federais, estaduais ou municipais.",
      [_LX + "APURAÇÃO IMPOSTO", _LX + "EXCEÇÃO DE IMPOSTOS", _LX + "OBRIGAÇÕES ESTADUAIS",
       _LX + "OBRIGAÇÕES FEDERAIS", _LX + "OBRIGAÇÕES MUNICIPAIS"], [TELA_LINX]),
    A("Linx Retaguarda", "Erro no financeiro", INC,
      "Contas a pagar, contas a receber ou conciliação de cartão.",
      [_LX + "CONTAS A PAGAR", _LX + "CONTAS A RECEBER", _LX + "CONCILIAÇÃO DE CARTÃO"], [TELA_LINX]),
    A("Linx Retaguarda", "Erro em pedido de compra ou de venda", INC, None,
      [_LX + "PEDIDO DE COMPRA", _LX + "PEDIDO DE VENDA"], [PEDIDO]),
    A("Linx Retaguarda", "Erro em estoque, custo ou inventário", INC, None,
      [_LX + "CUSTO MÉDIO", _LX + "INVENTÁRIO"], [TELA_LINX]),
    A("Linx Retaguarda", "Erro em cadastro", INC, "Cadastro de produto, cliente, fornecedor etc.",
      [_LX + "CADASTROS DIVERSOS LINX"], [TELA_LINX]),
    A("Linx Retaguarda", "Erro na produção (PCP)", INC, None, [_LX + "PCP PRODUCAO"], [TELA_LINX]),
    A("Linx Retaguarda", "Erro no transporte (TMS)", INC, None, [_LX + "TMS"], [TELA_LINX]),
    A("Linx Retaguarda", "Integração com o caixa das lojas", INC,
      "Vendas ou movimentos das lojas que não chegaram no Retaguarda.",
      [_LX + "INTEGRAÇÃO CAIXA LOJAS"]),
    A("Linx Retaguarda", "Relatório com erro", INC, None, [_LX + "RELATÓRIO COM ERRO"], [TELA_LINX]),
    A("Linx Retaguarda", "Acesso ao Linx", ACESSO,
      "Liberar acesso para alguém ou recuperar um acesso perdido.",
      [PN + "LIBERAR ACESSO - LINX RETAGUARDA", PD + "ACESSOS AO LINX - PERDI ACESSO DE USO"], [QUEM]),
    A("Linx Retaguarda", "Melhoria ou processo novo", SERV,
      "Mudar uma rotina que já existe ou criar uma nova. Conte como funciona hoje e o que precisa.",
      [PN + "LINX RETAGUARDA - APRIMORAR PROCESSO EXISTENTE", PN + "LINX RETAGUARDA - NOVO PROCESSO"]),
    A("Linx Retaguarda", "Nova versão para testes", SERV, None,
      [PN + "LINX RETAGUARDA - NOVA VERSÃO TESTES", PN + "LINX RETAGUARDA - NOVO VERSÃO TESTES"]),
    # ---- PLM ----
    A("PLM", "PLM com erro", INC, None, [PD + "PLM - ERRO AO ABRIR"], [TELEFONE]),
    A("PLM", "Acesso ao PLM", ACESSO, "Liberar acesso para alguém ou recuperar um acesso perdido.",
      [PN + "LIBERAR ACESSO - PLM", PD + "PLM - PERDI ACESSO DE USO"], [QUEM]),
    A("PLM", "Cadastro de item", SERV, None, [PN + "PLM - CADASTRO DE ITEM"]),
    # ---- WMS ----
    A("WMS (logística)", "WMS lento", INC, None, [PD + "WMS-COLETOR - SISTEMA LENTO"], [TELEFONE]),
    A("WMS (logística)", "Impressão no WMS não sai", INC, "Impressão de nota ou do gerenciador do terminal.",
      [PD + "WMS-GERENCIADOR - GERENCIADOR IMPRESSÃO TERMINAL", PD + "WMS-GERENCIADOR - IMPRESSÃO NOTA"],
      [TELEFONE]),
    # ---- outros ----
    A("RM / TOTVS", "Erro no RM", INC, "Admissão, relatórios inconsistentes ou outra rotina do RM.",
      [PD + "RM/TOTVS - ADMISSÃO", PD + "RM/TOTVS - RELATÓRIOS INCONSISTENTES"]),
    A("Franquias", "Dúvida ou integração de dados", SERV, None,
      [PD + "FRANQUIAS - DÍVIDAS SOBRE / OUTROS", PD + "FRANQUIAS - INTEGRAÇÃO DADOS"]),
    A("Outros sistemas", "Outbuy Center: falha no integrador", INC, None,
      [PD + "OUTBUYCENTER - FALHA INTEGRADOR"]),
    A("Outros sistemas", "Acesso à Academia Shoulder", ACESSO, None,
      [PN + "LIBERAR ACESSO - ACADEMIA SHOULDER"], [QUEM]),
    A("Outros sistemas", "Outro sistema", SERV, "Não achou o sistema na lista? Descreva o que precisa.",
      [PN + "OUTROS - SISTEMAS"]),
])

# =====================================================================================
_LL = PD + "LOJAS-LINX E OUTROS - "

SUPORTE_LOJAS = Plano("Suporte Lojas", [
    A("Linx na loja", "Linx parado no caixa", INC, "O Linx travou ou não abre no caixa.",
      [_LL + "LINX PAROU DE FUNCIONAR CX1"], [CAIXA, TELEFONE]),
    A("Linx na loja", "Não consigo abrir ou fechar o caixa", INC, None,
      [_LL + "ABERTURA OU ENCERRAMENTO CX"], [CAIXA, TELEFONE]),
    A("Linx na loja", "Venda não passa", INC, None, [_LL + "VENDA SEM PASSAR"], [CAIXA]),
    A("Linx na loja", "Erro em nota fiscal (NFC-e, saída, consignado)", INC,
      "Nota que não emite, não envia, ficou presa no monitor ou com sequência errada.",
      [_LL + "NFCe", _LL + "NOTA FISCAL SAIDA", _LL + "NOTA FISCAL CONSIGNADO",
       _LL + "MONITOR DE NOTA FISCAL ENVIO", _LL + "SEQUENCIAL DOCUMENTO FISCAL"], [CAIXA]),
    A("Linx na loja", "Pagamento com cartão (DTEF) ou Gift Card", INC, None,
      [_LL + "DTEF", _LL + "GIFT CARD"], [CAIXA]),
    A("Linx na loja", "Impressora do caixa não imprime", INC, None,
      [_LL + "IMPRESSORA NÃO IMPRIME"], [CAIXA]),
    A("Linx na loja", "Mobile Linx POS", INC, None, [_LL + "MOBILE LINX POS"]),
    A("Linx na loja", "Pickup ou Ship from Store", INC, None, [_LL + "PICKUP/SHIP FROM STORE"], [PEDIDO]),
    A("Linx na loja", "Reshop", SERV, None, [_LL + "RESHOP"]),
    A("Linx na loja", "Bônus (CRM)", INC, None, [_LL + "CRM_BÔNUS"]),
    A("Linx na loja", "Atualizar tabelas ou dados da loja", SERV,
      "Preços, tabelas ou dados que não chegaram na loja (DataSync / ETL).",
      [_LL + "ATUALIZAR TABELAS", _LL + "DATASYNC / ETL"]),
    A("Linx na loja", "Cadastro de funcionário no Linx", SERV, None, [_LL + "CADASTRO FUNCIONÁRIOS"]),
    A("Linx na loja", "Relatório do Linx com erro", INC, None, [_LL + "RELATÓRIO LINX ERRO"]),
    A("Linx na loja", "Outro problema no Linx", INC, None, [_LL + "OUTROS"]),
    A("Linx na loja", "Acesso ao Linx POS, Manager ou Wake", ACESSO, None,
      [PN + "LIBERAR ACESSO - LINX POS / MANAGER", PN + "LIBERAR ACESSO - WAKE"], [QUEM]),
    A("Linx na loja", "Atualização ou melhoria do Linx", SERV,
      "Atualizar versão, manutenção preventiva ou melhoria em um processo.",
      [PN + "LINX LOJAS - ATUALIZAR VERSÃO", PN + "LINX LOJAS - PREVENTIVA SISTEMICA",
       PN + "LINX LOJAS - APRIMORAR PROCESSO EXISTENTE"]),
    # ---- marketing e vendas ----
    A("Marketing e vendas", "Apoio ao SAC ou exceção para cliente", INC, None,
      [PD + "AÇOES MKT VENDAS - APOIO NO ATENDIMENTO SAC", PD + "AÇOES MKT VENDAS - EXCEÇÃO A FAVOR CLIENTE"]),
    A("Marketing e vendas", "Campanha para clientes", INC, None,
      [PD + "AÇOES MKT VENDAS - CAMPANHA PARA CLIENTES"]),
])

# =====================================================================================
_LR = PD + "LOJAS-REDES E EQUIPAMENTOS - "

REDES_LOJAS = Plano("Redes Lojas", [
    A("Caixa", "Caixa parado (não vende)", INC,
      "Informe o número do caixa e, se possível, envie um print do erro.",
      [PD + "CAIXAS ON-LINE"], [CAIXA, TELEFONE]),
    A("Caixa", "Pinpad ou leitor de código de barras", INC, None,
      [_LR + "PINPAD", _LR + "LEITOR DE CÓDIGO DE BARRAS"], [CAIXA]),
    A("Equipamentos", "Computador não liga ou não conecta", INC, None,
      [_LR + "COMPUTADOR NÃO LIGA / CONECTA"], [COMPUTADOR, TELEFONE]),
    A("Equipamentos", "Computador lento", INC, None, [_LR + "COMPUTADOR LENTO"], [COMPUTADOR]),
    A("Equipamentos", "Monitor, teclado ou mouse", INC, None,
      [_LR + "MONITOR/TECLADO/MOUSE",
       _LR + "MONITOR/TECLADO/MOUSE (TI - PRECISO ALGO NOVO - LOJAS-REDES E EQUIPAMENTOS)"], [COMPUTADOR]),
    A("Equipamentos", "Impressora laser", INC, None, [_LR + "IMPRESSORA LASER"]),
    A("Equipamentos", "Tablet", INC, None, [_LR + "TABLET"]),
    A("Equipamentos", "Câmeras ou DVR", INC, None, [_LR + "CÂMERAS / DVR"]),
    A("Equipamentos", "Nobreak, som ou outro equipamento", INC, None,
      [_LR + "NOBREAK", _LR + "SOM DO COMPUTADOR", _LR + "OUTROS DISPOSITIVOS"]),
    A("Equipamentos", "Programa com erro ou sumiu", INC, None,
      [PD + "PROGRAMA/SOFTWARES - ERRO DESCONHECIDO (Redes Lojas)",
       PD + "PROGRAMA/SOFTWARES - FALHA AO ABRIR (Redes Lojas)",
       PD + "PROGRAMA/SOFTWARES - SUMIU MEU PROGRAMA (Redes Lojas)"], [COMPUTADOR]),
    A("Internet e rede", "Internet fora do ar", INC, None, [_LR + "INTERNET SEM ACESSO"], [TELEFONE]),
    A("Internet e rede", "Internet lenta ou Wi-Fi com erro", INC, None,
      [_LR + "INTERNET LENTA", _LR + "WIFI COM ERRO"]),
    A("Internet e rede", "Acesso ao Wi-Fi Staff", ACESSO, None, [PN + "LIBERAR ACESSO - WIFI STAFF"], [QUEM]),
    A("Telefone e e-mail", "Celular da loja com defeito ou sem ligação", INC, None,
      [PD + "CELULAR LOJAS - DANIFICADO", PD + "CELULAR LOJAS - NÃO FAZ LIGAÇÕES"], [CELULAR]),
    A("Telefone e e-mail", "Celular da loja roubado ou furtado", INC,
      "Bloqueamos a linha e o aparelho. Se tiver, anexe o boletim de ocorrência.",
      [PD + "CELULAR LOJAS - ROUBADO/FURTADO"], [CELULAR]),
    A("Telefone e e-mail", "Telefone fixo com defeito ou sem ligação", INC, None,
      [PD + "TELEFONIA FIXA LOJAS - APARELHO DANIFICADO", PD + "TELEFONIA FIXA LOJAS - NÃO FAZ LIGAÇÃO"]),
    A("Telefone e e-mail", "E-mail não envia ou não recebe", INC, None,
      [PD + "E-MAIL - NÃO ENVIA OU RECEBE (Redes Lojas)"]),
])

# =====================================================================================
_CP = PD + "COMPUTADOR E PERIFÉRICOS - "
_NCP = PN + "COMPUTADOR E PERIFÉRICOS - "
_RS = PD + "REDES E SERVIDORES - "

REDES_SERVICOS = Plano("Redes e Serviços", [
    # ---- computador ----
    A("Computador e equipamentos", "Computador não liga", INC, None, [_CP + "COMPUTADOR NÃO LIGA"],
      [COMPUTADOR, TELEFONE]),
    A("Computador e equipamentos", "Computador lento", INC, None, [_CP + "EQUIPAMENTO LENTO"], [COMPUTADOR]),
    A("Computador e equipamentos", "Monitor, teclado ou mouse com defeito", INC, None,
      [_CP + "MONITOR", _CP + "MOUSE/TECLADO"], [COMPUTADOR]),
    A("Computador e equipamentos", "Pedir monitor, teclado, mouse ou outro equipamento", SERV, None,
      [_NCP + "MONITOR", _NCP + "TECLADO/MOUSE", _NCP + "OUTROS DISPOSITIVOS"]),
    A("Computador e equipamentos", "Mudar equipamento de lugar ou remover", SERV,
      "Mudança de mesa/sala (com a estrutura já pronta) ou retirada de equipamentos.",
      [_NCP + "MUDANÇA LOCAL COM INFRA OK", _NCP + "MUDANÇA LOCAL COM INFRA OK (REMOÇÃO DE ATIVOS)",
       _NCP + "REMOÇÃO DE ATIVOS"]),
    A("Computador e equipamentos", "Coletor com defeito", INC, None,
      [_CP + "COLETOR", PD + "WMS-COLETOR - 1 DISPOSITIVO S/ OPERAR"]),
    A("Computador e equipamentos", "Nobreak ou queda de energia", INC, None,
      [PD + "NOBREAK E REDE ELÉTRICA - DESLIGOU EQUIP"]),
    # ---- impressora ----
    A("Impressora", "Impressora não imprime", INC, None, [PD + "IMPRESSORA - INOPERANTE"]),
    A("Impressora", "Impressão ruim (borrando, fraca ou atolando)", INC, None,
      [PD + "IMPRESSORA - BORRANDO", PD + "IMPRESSORA - QUALIDADE FRACA", PD + "IMPRESSORA - ATOLANDO PAPEL"]),
    A("Impressora", "Adicionar impressora no computador", ACESSO, None,
      [PD + "IMPRESSORA - ADICIONAR ACESSO"], [COMPUTADOR]),
    # ---- internet e rede ----
    A("Internet e rede", "Sem internet ou sem rede", INC, "Também para intranet fora do ar.",
      [PD + "INTERNET - INDISPONÍVEL MEU ACESSO", _CP + "ACESSO À REDE",
       PD + "ACESSO INTERNET - PERDI ACESSO DE USO", PD + "INTRANET - INDISPONÍVEL MEU ACESSO"],
      [COMPUTADOR, TELEFONE]),
    A("Internet e rede", "Internet oscilando", INC, None, [PD + "INTERNET - OSCILANDO"]),
    A("Internet e rede", "Conexão remota (VPN) com problema", INC, None, [_RS + "CONEXÃO REMOTA"]),
    # ---- servidores ----
    A("Servidores e backup", "Servidor ou equipamento fora da rede", INC, None,
      [_RS + "SERVIDOR NÃO RESPONDE", _RS + "EQUIPAMENTO FORA DA REDE"]),
    A("Servidores e backup", "Restaurar arquivo ou backup", SERV,
      "Diga o caminho da pasta/arquivo e a data da versão que precisa.",
      [_RS + "RESTAURAR ARQUIVOS / BD", _RS + "BACKUP AUTOMÁTICO"]),
    A("Servidores e backup", "Segurança de dados", INC, "Vírus, e-mail suspeito, invasão ou vazamento de dados.",
      [_RS + "SEGURANÇA DE DADOS"]),
    # ---- e-mail ----
    A("E-mail", "E-mail não funciona", INC, "Não abre, não envia ou não recebe.",
      [PD + "E-MAIL - ERRO AO ACESSAR", PD + "E-MAIL - NÃO ENVIA OU RECEBE"]),
    A("E-mail", "Caixa de e-mail cheia", INC, None, [PD + "E-MAIL - EXCEDEU LIMITE"]),
    A("E-mail", "Grupo de e-mail (criar ou alterar)", SERV, None,
      [PN + "E-MAIL - GRUPO DE E-MAIL INCLUIR/ALTERAR"]),
    # ---- programas ----
    A("Programas", "Programa com erro ou sumiu", INC, None,
      [PD + "PROGRAMA/SOFTWARES - ERRO DESCONHECIDO", PD + "PROGRAMA/SOFTWARES - FALHA AO ABRIR",
       PD + "PROGRAMA/SOFTWARES - SUMIU MEU PROGRAMA"], [COMPUTADOR]),
    A("Programas", "Instalar ou atualizar programa", SERV, None,
      [PN + "PROGRAMAS/SOFTWARE - INSTALAÇÃO / CONFIGURAÇÃO", PN + "PROGRAMAS/SOFTWARE - ATUALIZAÇÃO LICENÇA / VERSÃO"],
      [COMPUTADOR]),
    A("Programas", "Comprar licença de programa", SERV, None, [PN + "PROGRAMAS/SOFTWARE - COMPRA/LICENCIAMENTO"]),
    # ---- telefone ----
    A("Celular e telefone", "Celular com defeito ou sem ligação", INC, None,
      [PD + "CELULAR - DANIFICADO", PD + "CELULAR - NÃO FAZ LIGAÇÃO"], [CELULAR]),
    A("Celular e telefone", "Celular roubado ou furtado", INC,
      "Bloqueamos a linha e o aparelho. Se tiver, anexe o boletim de ocorrência.",
      [PD + "CELULAR - ROUBADO/FURTADO"], [CELULAR]),
    A("Celular e telefone", "Pedir celular ou linha nova", SERV, None,
      [PN + "CELULAR - APARELHO NOVO", PN + "CELULAR - NOVA LINHA"]),
    A("Celular e telefone", "Transferir celular ou número", SERV, "Diga de quem para quem.",
      [PN + "CELULAR - TRANSFERIR APARELHO", PN + "CELULAR - TRANSFERIR NUMERO"], [CELULAR]),
    A("Celular e telefone", "Telefone fixo com defeito ou sem ligação", INC, None,
      [PD + "TELEFONIA FIXA - APARELHO DANIFICADO", PD + "TELEFONIA FIXA - NÃO FAZ LIGAÇÃO"]),
    A("Celular e telefone", "Pedir telefone fixo ou linha", SERV, None,
      [PN + "TELEFONIA FIXA - NOVA LINHA", PN + "TELEFONIA FIXA - NOVO APARELHO"]),
    # ---- acessos ----
    A("Acessos", "Pedir acesso (VPN, pasta de rede, site, Gmail...)", ACESSO,
      "Liberar um acesso novo ou recuperar um que foi perdido.",
      [PN + "LIBERAR ACESSO - CONEXÃO REMOTA VPN", PN + "LIBERAR ACESSO - PASTA DE REDE",
       PN + "LIBERAR ACESSO - INTERNET", PN + "LIBERAR ACESSO - GMAIL", PN + "LIBERAR ACESSO - OUTROS ACESSOS",
       PN + "OUTROS - ACESSOS", PD + "OUTROS ACESSOS - PERDI ACESSO DE USO"],
      [Campo("Acesso a quê?", TipoCampo.LISTA, obrigatorio=True,
             opcoes=["VPN (conexão remota)", "Pasta de rede", "Site ou internet", "Gmail", "Outro"]), QUEM]),
    # ---- colaboradores ----
    A("Colaboradores", "Desligamento de colaborador", SERV, None,
      ["RH - COLABORADORES - DESLIGAMENTO DE COLABORADOR"], None),
])

# =====================================================================================
_B2B = PD + "B2B - "
_B2C = PD + "B2C - "

DIGITAL = Plano("Digital", [
    A("B2B", "Pedido, produto ou estoque com erro", INC, None,
      [_B2B + "PEDIDO", _B2B + "PRODUTO", _B2B + "ESTOQUE"],
      [Campo("Pedido ou produto", ajuda="Número do pedido ou referência do produto.")]),
    A("B2B", "Site lento ou fora do ar", INC, None, [_B2B + "LENTIDÃO GERAL SISTEMA"]),
    A("B2B", "Acesso ao B2B", ACESSO, "Liberar acesso para alguém ou recuperar um acesso perdido.",
      [PN + "LIBERAR ACESSO - B2B", _B2B + "PERDI ACESSO DE USO"], [QUEM]),
    A("B2C", "Site fora do ar ou com erro", INC, "Loja on-line (VTEX) não abre ou mostra erro.",
      [_B2C + "FALHA AO ABRIR", _B2C + "VTEX"]),
    A("B2C", "Pedido, faturamento ou entrega", INC, None,
      [_B2C + "FATURAMENTO", _B2C + "TRANSPORTADORA"], [PEDIDO]),
    A("B2C", "Produto com erro no site", INC, "Preço, foto, estoque ou descrição errados.", [_B2C + "PRODUTO"]),
    A("B2C", "Ativar ou desativar seller", SERV, None,
      [_B2C + "ATIVAR SELLER", _B2C + "DESATIVAR SELLER"], [Campo("Qual seller?", obrigatorio=True)]),
    A("B2C", "Acesso ao B2C", ACESSO, None, [PN + "LIBERAR ACESSO - B2C"], [QUEM]),
    A("Apps e plataformas", "Nova funcionalidade ou melhoria", SERV,
      "Diga se é no B2B, no B2C ou em outra plataforma, e o que precisa.",
      [PN + "B2B - DEV PLATAFORMAS", PN + "B2C - DEV PLATAFORMAS", PN + "OUTROS - DEV PLATAFORMAS"]),
    A("Apps e plataformas", "Acesso aos apps Shoulder ou Workvivo", ACESSO, None,
      [PN + "LIBERAR ACESSO - APPS SHOULDER", PN + "LIBERAR ACESSO - WORKVIVO"], [QUEM]),
])

# =====================================================================================
_CX = "CAIXAS ON-LINE - "

NEGOCIOS = Plano("Negócios", [
    A("Caixas On-line", "Informação errada", INC, None, [PD + _CX + "INFORMAÇÃO NÃO PROCEDE"]),
    A("Caixas On-line", "Acesso", ACESSO, "Liberar acesso para alguém ou recuperar um acesso perdido.",
      [PN + _CX + "LIBERAR ACESSO", PD + _CX + "PERDA DE ACESSO"], [QUEM]),
    A("Caixas On-line", "Alteração ou melhoria", SERV, None,
      [PN + _CX + "ALTERAÇÃO", PN + _CX + "MELHORIAS"]),
])

# =====================================================================================
_ED = "CABINE FISCAL - Entrega de Documentos - "
_FT = "CABINE FISCAL - Faturamento - "
DOC = [Campo("Data de Vencimento"), Campo("Nº da nota"), Campo("Fornecedor"),
       Campo("Informe a quantidade de documentos em anexo")]
TIPO_FAT = Campo("Tipo de Solicitação - Faturamento")
RETROATIVO = "Chamados abertos com datas retroativas serão cancelados."

CABINE_FISCAL = Plano("Cabine Fiscal", [
    A("Entrega de documentos", "Compras", SERV, RETROATIVO, [_ED + "Compras"],
      [*DOC, Campo("Solicitação (Compra/Risco)"), PEDIDO]),
    A("Entrega de documentos", "Serviços", SERV, RETROATIVO, [_ED + "Serviço"],
      [*DOC, Campo("Solicitação (Serviços)"), PEDIDO]),
    A("Entrega de documentos", "Frete", SERV, RETROATIVO, [_ED + "Frete"], [*DOC, Campo("Solicitação (Frete)")]),
    A("Entrega de documentos", "Devolução", SERV, RETROATIVO, [_ED + "Devolução"],
      [*DOC, Campo("Solicitação (Devolução)")]),
    A("Entrega de documentos", "Cartão corporativo e Uber", SERV, RETROATIVO,
      [_ED + "Cartão Coorporativo e Uber"], [*DOC, Campo("Solicitação (Uber/Cartão)")]),
    A("Entrega de documentos", "Reembolso a funcionário", SERV, RETROATIVO, [_ED + "Reembolso a funcionário"],
      [*DOC, Campo("Solicitação (Reembolso)")]),
    A("Entrega de documentos", "Outros documentos", SERV, RETROATIVO, [_ED + "Outros"],
      [*DOC, Campo("Solicitação (Outros)")]),
    A("Faturamento", "Emitir nota fiscal", SERV, "Anexe o pedido ou os dados da nota.",
      [_FT + "Venda", _FT + "Transferência", _FT + "Devolução", _FT + "Remessa para Conserto",
       _FT + "Remessa para indl", _FT + "Emissão de Notas Bonificação/Amostra"],
      [Campo("Qual nota?", TipoCampo.LISTA, obrigatorio=True,
             opcoes=["Venda", "Transferência", "Devolução", "Remessa para conserto",
                     "Remessa para industrialização", "Bonificação ou amostra"]), TIPO_FAT]),
    A("Faturamento", "Carta de correção", SERV, "Informe a nota e o que precisa ser corrigido.",
      [_FT + "Carta de Correção"], [Campo("Nº da nota"), TIPO_FAT]),
])

PLANOS = {
    "engenharia-dados": ENGENHARIA_DADOS,
    "sistemas": SISTEMAS,
    "suporte-lojas": SUPORTE_LOJAS,
    "redes-lojas": REDES_LOJAS,
    "redes-servicos": REDES_SERVICOS,
    "digital": DIGITAL,
    "negocios": NEGOCIOS,
    "cabine-fiscal": CABINE_FISCAL,
}
