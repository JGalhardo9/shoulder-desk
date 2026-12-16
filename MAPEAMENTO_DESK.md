# Mapeamento do Desk Manager (shoulder.desk.ms) — Módulo Chamados

Levantado em 14/12/2026 a partir do Portal do Operador (`?Ticket#...`).
Objetivo: servir de base para o sistema de chamados próprio.

---

## 1. Navegação (menu lateral)

| Seção | Tela | Rota (hash) |
|---|---|---|
| — | Dashboard | `#Home` |
| Embed | Chamados legados | `#Embed000001` |
| Lançamentos | Lista de Chamados | `#ChamadosSuporte` |
| | ↳ Eventos / Requisições de Serviço / Incidente / Problema | filtros por Tipo de Ocorrência |
| | Agenda de Chamados | `#ChamadosSuporteAgenda` |
| | Notificações | `#Notificacoes` |
| Cadastros | Categorias | `#Categorias` |
| | Sub-Categorias | `#SubCategorias` |
| | Tipos | `#Tipos` |
| | Solicitações (canais) | `#Solicitacoes` |
| | Tipo de Ocorrências | `#TipoOcorrencias` |
| | Auto-Categorias | `#AutoCategorias` |
| | Forma de Atendimento | `#FormaAtendimento` |
| | Status | `#Status` |
| | Causas | `#Causas` |
| | Frases Prontas | `#FrasesProntas` |

Topo: busca global, notificações, Agent/IA, apps (KB, Tarefas, CMDB, Despesas...), tela cheia.
Há também um **Portal do Solicitante** separado (por onde as lojas abrem chamados).

---

## 2. Dashboard (`#Home`)

- Cards: **Não Categorizados**, **Em Aberto**, **Meus Chamados**, **Compartilhado Comigo**.
- Gráfico de barras: chamados **Abertos x Finalizados** por mês (agrupamento selecionável: Mês…), últimos 12 meses.
- Donut: distribuição por **Status**.

---

## 3. Lista de Chamados (`#ChamadosSuporte`)

**Abas/filtros rápidos:** Em Aberto · Meus Chamados · Na Fila · Aguardando Aprovação · Aguardando Atendimento · Aguardando Cliente · Agendamento · Andamento · Aguardando Terceiros (+ favoritos, compartilhados, filtro avançado).

**Toolbar:** atualizar, contador (ex. 15/30), ações em massa (comentar, favoritar, compartilhar, vincular, imprimir, exportar, duplicar), filtro, busca + busca com IA.

**Colunas:**
| Coluna | Conteúdo |
|---|---|
| Código | `MMAA-NNNNNN` (ex. `1226-002351` = dez/26, sequencial) + ícones (filho/solicitante) |
| Pr. | prioridade (ícone/número) |
| Criação / Alterado | data + hora |
| St. | ícone do status |
| Assunto | título + prévia da descrição |
| SLA Expira | data/hora + indicador (Normal/Atrasado) |
| Solicitante | nome + unidade/loja (badge com nº de chamados abertos do solicitante) |
| Distribuição | operador ou "Na Fila" + grupo ("SEM CLASSIFICAÇÃO", "ENGENHARIA DE DADOS"...) |
| Aç | nº de ações/interações |
| 📎 | anexos |

Estado vazio: "Parabéns, você não tem chamados por aqui."

---

## 4. Tela do Chamado (modal "Salvar Chamado")

**Cabeçalho:** `#código - assunto` · botão **Resumo com IA**
- Barra SLA: "SLA Restante 4h45min, 2º Atendimento – Expira em …" (SLA em 2 fases: 1º atendimento e solução)
- Total de horas de ações contabilizadas
- Solicitante/unidade/e-mail · ações: editar, favoritar, encaminhar, vincular, criar filho

**Abas:** Interações · Comentários (internos) · Processos (workflow) · Anexos · Log (auditoria)

**Nova interação:**
- Status (obrigatório) · Descrição (rich text, speech-to-text) · Anexar arquivos
- Ação Avançada: Forma de atendimento, agendamento (início/fim), terceiros + protocolo, transferir para grupo/operador, causa, aprovadores (sequencial/todos), frase pronta, First Call Resolution
- Painel **Sugestões** (manuais e IA): atalhos tipo "Resolvido + Causa: Melhoria", "Transferência para X"

**Timeline:** interações em ordem decrescente, com data/hora, canal ("via Portal do Solicitante") e autor.

### Campos do modelo `TChamado` (extraídos do formulário)
```
Chave, Codigo, CodChamado, CodCliente, Solicitante, NomeUsuario, SobrenomeUsuario
Assunto, Descricao, Fantasia (unidade)
CodStatusAtual, NomeStatus, EmAtendimento, Categorizado
Prioridade, NomePrioridade
NomeCategoria, NomeSubCategoria, NomeTipo, CodTipoOcorrencia, NomeTipoOcorrencia
NomeSolicitacao (canal), CodFormaAtAtual, CodAutoCat
Operador, DistribuicaoOp, DistribuicaoGr, Grupo, NomeGrupo, Terceiros
ChamadoFilho, AP (aprovação)
Criacao/DataCriacao/HoraCriacao, Alterado/DataAlteracao, Finalizacao/DataFinalizacao, Cancelamento
Agendamento, AgendamentoFim
ExpiraEm, SlaInternoCliente, SlaAtual, Sla1TempoRestante, Sla2TempoRestante,
SLADtaExpira, SlaAndamento, Escalonamento, DataScaling, RespScalingNomeCompleto
Métricas: IdadeChamadoAbertura, AberturaAteAtendimento, AtendimentoAteSolucao,
          AberturaAteSolucao, AberturaAteFinalizacao, TotalAcoes, QtAnexos, FCRElegivel
```
Interação (`TAcoes`): TipoInteracao, CodFormaAtendimento, CodStatus, HoraInicial, FirstCallInteracao,
CodAgendamento, Data/HoraAgendamento(Fim), ConfirmaTerceiro, CodTerceiros, Protocolo,
TransferirGrupo, TransferirOperador, CodCausa, CodAprovador[], CodFPMsg (frase pronta), Anexos.
Comentário (`TComentario`): Operadores (menções), texto. Log (`TChamadoHistorico`): LogTipo.

---

## 5. Abrir Chamado (modal "Criar Chamado")

Solicitante (ou "Meu Solicitante") · Assunto (= Auto-Categoria) · Solicitação (canal) · Tipo de Ocorrência ·
**Impacto** (Baixa/Média/Alta) · **Urgência** (Baixa/Média/Alta) · Categoria · Tipo · Descrição ·
botão "Sugerir Auto-Categorias" (IA) · First Call Resolution · Transferência · Opcionais · Anexos (máx 20 MB/arquivo) ·
"Continuar Criando" / "Salvar".

---

## 6. Cadastros (dados atuais)

| Cadastro | Colunas | Valores atuais |
|---|---|---|
| **Categorias** | Nome | Backlog, ChatBot, DÚVIDAS, INTEGRAÇÕES, RH - Comissões, RH - Folha de Pagamento, RH - Saúde e Segurança, TI - PAROU DE FUNCIONAR, TI - PRECISO ALGO NOVO |
| **Sub-Categorias** | Categoria, Sub-Categoria | ex.: ChatBot › RH - Desligamento; DÚVIDAS › BI, BPM, B2C, Computador e Periféricos… |
| **Tipos** | Nome | Nova versão testes, Perda de acesso, Informação não procede, Alteração, Melhorias, Caixas on-line, Negócios, Remoção de ativos, Gmail, Wake, Workvivo, Academia Shoulder… |
| **Solicitações** (canal) | Nome | Internamente, WhatsApp, Email, Telefone, Portal do Solicitante |
| **Tipo de Ocorrência** | Nome | Requisição de Serviço, Requisição de Acesso, Incidente, Tarefa, Problema, Informação |
| **Status** | Nome, Frase Pronta, Ícone, Opções | Pendente, Aguardando Aprovação, Aguardando Atendimento, Aguardando Cliente, Aguardando Terceiros, Agendamento, Andamento, Transferência, Resolvido, Cancelado |
| **Causas** | Nome | Melhoria, Sem ação do TI, Esclarecimento de Dúvidas, Falha Sistêmica, Falha Operacional |
| **Frases Prontas** | Nome, Auto-Categorias, Idioma | respostas padrão (finalização, aguardando solicitante…) |
| **Auto-Categorias** | Assunto, Grupo, Configurações | ver abaixo |

### Auto-Categoria (peça central do roteamento)
É o "item de catálogo" que o solicitante escolhe como **Assunto**. Ex.: `TI - PRECISO ALGO NOVO - LINX RETAGUARDA - NOVA VERSÃO TESTES → grupo Sistemas`.
Campos: Assunto · Catálogos de Serviço (ex. Lojas, Sistemas) · Valor padrão (hora) · **Grupo** responsável ·
Tipo de Ocorrência · Impacto · Urgência · Categoria(+Sub) · Tipo · Descrição · SMS · Campos Extras.
Abas: Cadastro, Idioma, First Call Resolution, **Aprovação**, Processos, Log.
→ Ao escolher o assunto, o chamado já nasce categorizado, priorizado (Impacto × Urgência) e roteado ao grupo.

---

## 7. Endpoints observados (backend é server-rendered + AJAX)
`/Ticket/dashboard`, `/ChamadosSuporte/lista`, `/ChamadosSuporte/ListaStatusAcao`, `/Categorias/lista`,
`/SubCategorias/lista`, `/Tipos/lista`, `/CampoExtra/lista`, `/AlertasSuporte`, `/Relatorios/lista`,
realtime em `integrations.desk.ms/v1/realtime` (atualização ao vivo da lista).

---

## 8. Sugestão de modelo para o sistema próprio (MVP)

```
usuario(id, nome, email, perfil[solicitante|operador|admin], unidade_id)
unidade(id, codigo, nome)                 -- lojas: "072-Shoulder Leblon"
grupo(id, nome) / grupo_operador(grupo_id, usuario_id)
categoria(id, nome) / subcategoria(id, categoria_id, nome)
tipo(id, nome) / tipo_ocorrencia(id, nome) / canal(id, nome) / causa(id, nome)
status(id, nome, frase_padrao, icone, finaliza bool, pausa_sla bool)
catalogo(id, nome)
auto_categoria(id, assunto, catalogo_id, grupo_id, tipo_ocorrencia_id, categoria_id,
               subcategoria_id, tipo_id, impacto, urgencia, exige_aprovacao, sla_id)
sla(id, nome, prioridade, minutos_1o_atendimento, minutos_solucao, calendario_id)
chamado(id, codigo 'MMAA-NNNNNN', solicitante_id, unidade_id, auto_categoria_id,
        assunto, descricao, canal_id, impacto, urgencia, prioridade,
        status_id, grupo_id, operador_id, pai_id,
        criado_em, atualizado_em, primeiro_atendimento_em, resolvido_em, finalizado_em,
        sla1_expira_em, sla2_expira_em, causa_id, fcr bool)
interacao(id, chamado_id, autor_id, status_id, texto, publico bool, forma_atendimento,
          minutos_gastos, transferido_grupo_id, transferido_operador_id, criado_em)
comentario_interno(id, chamado_id, autor_id, texto, mencoes[])
anexo(id, chamado_id, interacao_id, nome, url, tamanho)
aprovacao(id, chamado_id, aprovador_id, ordem, decisao, decidido_em)
frase_pronta(id, nome, texto, auto_categoria_id)
log(id, chamado_id, usuario_id, acao, antes jsonb, depois jsonb, em)
```

Prioridades de entrega sugeridas:
1. Portal do solicitante (abrir/acompanhar) + lista e tela do operador + status/interações/anexos
2. Auto-categorias com roteamento por grupo + matriz Impacto×Urgência
3. SLA em 2 fases com calendário útil, pausa por status e escalonamento
4. Dashboard, agenda, aprovações, frases prontas, notificações (e-mail/WhatsApp)
5. IA (resumo, sugestão de categoria/resposta)

---

## 9. Portal do Solicitante (`?Portal#Chamados`)

Levantado em 14/12/2026, logado como colaborador do escritório. É por aqui que o colaborador abre e acompanha os próprios chamados.

### 9.1 Navegação
Menu lateral: **Dashboard** · Portal → **Chamados** · Quadro de Projetos · Whiteboard · Base de Conhecimento · Notificações · Relatório de Chamados.
Topo: busca, notificações, perfil, tela cheia.

### 9.2 Lista "Meus chamados"
- **Abas:** Todos · Em Aberto · Compartilhados · Aguardando Terceiros · Andamento · Agendamento · Aguardando Cliente · Cancelado · Resolvido · Aguardando Atendimento · Aguardando Aprovação. Um dropdown no fim oferece mais opções. A aba padrão ao entrar é *Aguardando Atendimento*.
- **Toolbar:** atualizar, contador (`10/10`), filtro e busca.
- **Colunas:** Código · Criação (data + hora) · St. (ícone) · Assunto (título + prévia da descrição) · Solicitante (nome + unidade, ex. "Shoulder - Escritório") · Operador (nome + grupo, ex. "Redes E Serviços") · Aç (nº de interações) · Anexos.
- Estado vazio: "Oooops... Nenhum Registro encontrado..."
- **Botão flutuante "+"** (canto inferior direito) abre o modal **Criar Chamado**.

### 9.3 Criar Chamado (modal)
1. **Assunto**: o único campo inicial. Ele pode ser escolhido de dois jeitos, alternados pelo botão "Alterar para o modo Blocos/Lista":
   - **Modo Lista:** um select com busca e as 213 auto-categorias pelo nome completo (`TI - PAROU DE FUNCIONAR - B2B - ESTOQUE`).
   - **Modo Blocos:** navegação por **tiles** nível a nível, com breadcrumb clicável (`» TI » PRECISO ALGO NOVO » …`). Por trás são selects encadeados (`AutoCategoriaArvore`).
     Nível 1: **CABINE FISCAL** | **TI**. Nível 2 (TI): **PAROU DE FUNCIONAR** (ícone de bug) | **PRECISO ALGO NOVO**. Nível 3: categoria (B2B, Linx…). Nível 4: tipo.
2. Ao escolher o assunto aparecem:
   - **Aviso de repetição:** "Você possui 1 chamado deste mesmo Assunto Finalizado nos últimos 15 dias".
   - **Campos Extras** (variam por assunto, com alternância de layout em 1 ou 2 colunas). Veja 9.4.
   - **Descrição** (rich text) · **Anexar Arquivos** (múltiplos).
3. Rodapé: checkbox **Continuar Criando** (mantém o modal aberto para abrir outro) · **Criar**.
4. O solicitante vem fixo como o usuário logado (`TChamado[CodUsuario]`). O colaborador não escolhe canal, prioridade, urgência nem grupo. Tudo isso vem da auto-categoria.

### 9.4 Campos extras por assunto (amostra)
| Assunto | Campos extras |
|---|---|
| Todos os de **TI** testados (Programas/Software, Linx Retaguarda, Liberar Acesso, Impressora, Lojas-Linx) | Nome do Solicitante (texto) · Nome Computador / Equipamento - Atual (texto) · Departamento (select) · Contato telefônico (número) |
| CABINE FISCAL - Faturamento - Venda | **Tipo de Solicitação - Faturamento** (select, *obrigatório*): Ativo / Consumível / Matéria Prima / Produto Acabado / Outros |
| CABINE FISCAL - Entrega de Documentos - Compras | Data de Vencimento (data, com ícone de ajuda) · Nº da nota · Fornecedor · Informe a quantidade de documentos em anexo · Solicitação (Compra/Risco) (select: Compra consumo / Compra Ativo / Projeto / Risco Sacado) · Número do pedido |

Opções de **Departamento:** Loja, Comercial, Contabil, Criação, Estilo, Marketing, Compras Tecidos, Suprimentos, Financeiro, Fiscal, TI, Diretoria, PPCP, Logistica, Aviamento, ADM, Planejamento, Facilities, CEX, Ecommerce, Showroom, RH, Juridico, Corte, Produção, Comex, Visual Merchandising, Qualidade, Cabine Fiscal, Expansão.

→ Precisamos de um cadastro de **campos extras por auto-categoria** (tipo: texto/número/data/select, opções, obrigatório, ordem, texto de ajuda). Esse cadastro ainda não existe no ShoulderDesk.

### 9.5 Catálogo de assuntos (213 itens)
`P` = TI - PAROU DE FUNCIONAR · `N` = TI - PRECISO ALGO NOVO. Há itens com o nome duplicado (ex. BPM, E-MAIL, PROGRAMA/SOFTWARES), provavelmente apontando para grupos diferentes.

- **CABINE FISCAL - Entrega de Documentos:** Cartão Coorporativo e Uber, Compras, Devolução, Frete, Outros, Reembolso a funcionário, Serviço
- **CABINE FISCAL - Faturamento:** Carta de Correção, Devolução, Emissão de Notas Bonificação/Amostra, Remessa para Conserto, Remessa para indl, Transferência, Venda
- **P - ACESSO BI / ACESSO INTERNET / ACESSOS AO LINX / OUTROS ACESSOS:** PERDI ACESSO DE USO
- **P - AÇOES MKT VENDAS:** APOIO NO ATENDIMENTO SAC, CAMPANHA PARA CLIENTES, EXCEÇÃO A FAVOR CLIENTE
- **P - APPS SHOULDER:** ERRO DESCONHECIDO, FALHA AO ABRIR
- **P - B2B:** ESTOQUE, LENTIDÃO GERAL SISTEMA, PEDIDO, PERDI ACESSO DE USO, PRODUTO
- **P - B2C:** ATIVAR SELLER, DESATIVAR SELLER, FALHA AO ABRIR, FATURAMENTO, PRODUTO, TRANSPORTADORA, VTEX
- **P - BI:** CARGA ATRASADA +12h, FALHA AO ABRIR, INFORMAÇÃO NÃO PROCEDE, NPRINTING
- **P - BPM:** DESTINO NÃO RECEBE, FALHA AO ABRIR, FALHA NO PREENCHIMENTO (cada um 2×)
- **P - CAIXAS ON-LINE:** INFORMAÇÃO NÃO PROCEDE, PERDA DE ACESSO
- **P - CELULAR / CELULAR LOJAS:** DANIFICADO, NÃO FAZ LIGAÇÃO(ÕES), ROUBADO/FURTADO
- **P - COMPUTADOR E PERIFÉRICOS:** ACESSO À REDE, COLETOR, COMPUTADOR NÃO LIGA, EQUIPAMENTO LENTO, MONITOR, MOUSE/TECLADO
- **P - E-MAIL:** ERRO AO ACESSAR, EXCEDEU LIMITE, NÃO ENVIA OU RECEBE (2×), RELATÓRIO GERENCIAL
- **P - FRANQUIAS:** DÍVIDAS SOBRE / OUTROS, INTEGRAÇÃO DADOS
- **P - IMPRESSORA:** ADICIONAR ACESSO, ATOLANDO PAPEL, BORRANDO, INOPERANTE, QUALIDADE FRACA
- **P - INTERNET:** INDISPONÍVEL MEU ACESSO, OSCILANDO · **P - INTRANET:** INDISPONÍVEL MEU ACESSO
- **P - LINX RETAGUARDA:** APURAÇÃO IMPOSTO, CADASTROS DIVERSOS LINX, CONCILIAÇÃO DE CARTÃO, CONTAS A PAGAR, CONTAS A RECEBER, CUSTO MÉDIO, EXCEÇÃO DE IMPOSTOS, FALHA AO ABRIR +D 3 USUÁRIOS, FALHA AO ABRIR MEU USUÁRIO, FATURAMENTO COM ERRO, INTEGRAÇÃO CAIXA LOJAS, INVENTÁRIO, NOTA FISCAL ENTRADA, NOTA FISCAL SAÍDA, OBRIGAÇÕES ESTADUAIS/FEDERAIS/MUNICIPAIS, PCP PRODUCAO, PEDIDO DE COMPRA, PEDIDO DE VENDA, RELATÓRIO COM ERRO, TMS
- **P - LOJAS-LINX E OUTROS:** ABERTURA OU ENCERRAMENTO CX, ATUALIZAR TABELAS, BPM, CADASTRO FUNCIONÁRIOS, CRM_BÔNUS, DATASYNC / ETL, DTEF, GIFT CARD, IMPRESSORA NÃO IMPRIME, LINX PAROU DE FUNCIONAR CX1, MOBILE LINX POS, MONITOR DE NOTA FISCAL ENVIO, NFCe, NOTA FISCAL CONSIGNADO, NOTA FISCAL SAIDA, OUTROS, PICKUP/SHIP FROM STORE, RELATÓRIO LINX ERRO, RELATÓRIOS DE BI, RESHOP, SEQUENCIAL DOCUMENTO FISCAL, VENDA SEM PASSAR
- **P - LOJAS-REDES E EQUIPAMENTOS:** CÂMERAS / DVR, COMPUTADOR LENTO, COMPUTADOR NÃO LIGA / CONECTA, IMPRESSORA LASER, INTERNET LENTA, INTERNET SEM ACESSO, LEITOR DE CÓDIGO DE BARRAS, MONITOR/TECLADO/MOUSE (2×), NOBREAK, OUTROS DISPOSITIVOS, PINPAD, SOM DO COMPUTADOR, TABLET, WIFI COM ERRO
- **P - NOBREAK E REDE ELÉTRICA:** DESLIGOU EQUIP · **P - OUTBUYCENTER:** FALHA INTEGRADOR
- **P - PLM:** ERRO AO ABRIR, PERDI ACESSO DE USO
- **P - PROGRAMA/SOFTWARES:** ERRO DESCONHECIDO, FALHA AO ABRIR (2×), SUMIU MEU PROGRAMA (2×)
- **P - REDES E SERVIDORES:** BACKUP AUTOMÁTICO, CONEXÃO REMOTA, EQUIPAMENTO FORA DA REDE, RESTAURAR ARQUIVOS / BD, SEGURANÇA DE DADOS, SERVIDOR NÃO RESPONDE
- **P - RM/TOTVS:** ADMISSÃO, RELATÓRIOS INCONSISTENTES
- **P - TELEFONIA FIXA / TELEFONIA FIXA LOJAS:** APARELHO DANIFICADO, NÃO FAZ LIGAÇÃO
- **P - WMS-COLETOR:** 1 DISPOSITIVO S/ OPERAR, SISTEMA LENTO · **P - WMS-GERENCIADOR:** GERENCIADOR IMPRESSÃO TERMINAL, IMPRESSÃO NOTA
- **N - B2B / B2C:** DEV PLATAFORMAS
- **N - CAIXAS ON-LINE:** ALTERAÇÃO, LIBERAR ACESSO, MELHORIAS
- **N - CELULAR:** APARELHO NOVO, NOVA LINHA, TRANSFERIR APARELHO, TRANSFERIR NUMERO
- **N - COMPUTADOR E PERIFÉRICOS:** MONITOR, MUDANÇA LOCAL COM INFRA OK (2×), OUTROS DISPOSITIVOS, REMOÇÃO DE ATIVOS, TECLADO/MOUSE
- **N - E-MAIL:** GRUPO DE E-MAIL INCLUIR/ALTERAR
- **N - LIBERAR ACESSO:** ACADEMIA SHOULDER, APPS SHOULDER, B2B, B2C, BI, BPM, CONEXÃO REMOTA VPN, GMAIL, INTERNET, LINX POS / MANAGER, LINX RETAGUARDA, OUTROS ACESSOS, PASTA DE REDE, PLM, WAKE, WIFI STAFF, WORKVIVO
- **N - LINX LOJAS:** APRIMORAR PROCESSO EXISTENTE, ATUALIZAR VERSÃO, PREVENTIVA SISTEMICA
- **N - LINX RETAGUARDA:** APRIMORAR PROCESSO EXISTENTE, NOVO PROCESSO, NOVO VERSÃO TESTES
- **N - NEGÓCIOS (BI/BPM/PROC):** ANALISAR MELHORIA PROCESSO, APRIMORAR BI EXISTENTE, APRIMORAR BPM EXISTENTE, INTEGRAÇÃO DE DADOS COM PARCEIROS, NOVO BI, NOVO BPM, RELATÓRIO GERENCIAL
- **N - OUTROS:** ACESSOS, DEV PLATAFORMAS, SISTEMAS
- **N - PLM:** CADASTRO DE ITEM
- **N - PROGRAMAS/SOFTWARE:** ATUALIZAÇÃO LICENÇA / VERSÃO, COMPRA/LICENCIAMENTO, INSTALAÇÃO / CONFIGURAÇÃO
- **N - TELEFONIA FIXA:** NOVA LINHA, NOVO APARELHO

### 9.6 Tela do chamado no portal (modal "Interagir no Chamado")
- Cabeçalho: `#código assunto`.
- Chamado finalizado: faixa amarela "Este chamado não permite novas Interações!". O formulário de resposta some.
- **Timeline vertical** com as bolhas numeradas pela ordem da interação (a mais nova no topo). Interações do operador ficam à direita (ícone de headset). A descrição original fica à esquerda, embaixo, marcada como "Descrição do Chamado".
- As interações do meio ficam recolhidas atrás de **"Ver Todas as Interações"**.
- Cada bolha mostra data/hora + "via <canal>" (Normal, Telefone…), texto, **Status** e **Operador**, e um botão "Mais Informações" que expande os detalhes.
- Na descrição original aparecem: Solicitante · Tipo de Ocorrência (ex. Requisição de Serviço) · Categoria · Tipo.
- Não foi possível ver o formulário de resposta de um chamado aberto, porque o usuário não tinha nenhum chamado aberto.
