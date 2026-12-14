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
