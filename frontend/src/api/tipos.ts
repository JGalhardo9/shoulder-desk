/** Tipos das respostas da API (espelham backend/app/schemas). */

export type Perfil = "S" | "O" | "A";

export const NOME_PERFIL: Record<Perfil, string> = {
  S: "Solicitante",
  O: "Operador",
  A: "Administrador",
};

export interface Usuario {
  id: number;
  nome: string;
  email: string;
  perfil: Perfil;
  unidade_id: number | null;
  grupos_ids: number[];
  ativo: boolean;
}

export interface Cadastro {
  id: number;
  nome: string;
  ativo: boolean;
}

export interface Contadores {
  em_aberto: number;
  meus: number;
  na_fila: number;
  nao_categorizados: number;
  por_status: Record<string, number>;
}

/* ---------- Chamados ---------- */

export type Situacao = "A" | "P" | "F" | "C";

export const NOME_SITUACAO: Record<Situacao, string> = {
  A: "Aberto",
  P: "Pausado",
  F: "Finalizado",
  C: "Cancelado",
};

export interface Ref {
  id: number;
  nome: string;
}

export interface PrioridadeRef extends Ref {
  cor: string | null;
}

export interface StatusRef extends Ref {
  situacao: Situacao;
  cor: string | null;
}

export interface UnidadeRef {
  id: number;
  codigo: string;
  nome: string;
}

export type Aba = "em_aberto" | "meus" | "na_fila" | "nao_categorizados" | "encerrados" | "todos";

export interface ChamadoItem {
  id: number;
  codigo: string;
  assunto: string;
  prioridade: PrioridadeRef;
  status: StatusRef;
  solicitante: Ref;
  unidade: UnidadeRef | null;
  grupo: Ref | null;
  operador: Ref | null;
  criado_em: string;
  atualizado_em: string;
  sla_expira_em: string | null;
  /** só vem para operadores */
  sla_resumo: SlaResumo | null;
  total_interacoes: number;
  total_anexos: number;
  /** só vem para operadores (vazio para o solicitante) */
  tags: TagRef[];
}

export interface PaginaChamados {
  itens: ChamadoItem[];
  total: number;
  pagina: number;
  tamanho: number;
}

export interface Anexo {
  id: number;
  nome_arquivo: string;
  content_type: string;
  tamanho_bytes: number;
  interacao_id: number | null;
  enviado_por: Ref;
  criado_em: string;
}

export interface Interacao {
  id: number;
  autor: Ref;
  texto: string | null;
  publica: boolean;
  status_anterior: StatusRef | null;
  status: StatusRef | null;
  transferido_grupo: Ref | null;
  transferido_operador: Ref | null;
  causa_id: number | null;
  minutos_gastos: number | null;
  protocolo_terceiro: string | null;
  criado_em: string;
}

export interface Comentario {
  id: number;
  autor: Ref;
  texto: string;
  mencionados: Ref[];
  criado_em: string;
}

export interface LogChamado {
  id: number;
  usuario: Ref | null;
  acao: string;
  detalhe: string | null;
  criado_em: string;
}

export interface ChamadoDetalhe extends ChamadoItem {
  descricao: string;
  canal: Ref;
  aberto_por: Ref;
  auto_categoria_id: number | null;
  tipo_ocorrencia: Ref | null;
  categoria: Ref | null;
  sub_categoria: Ref | null;
  tipo: Ref | null;
  impacto: number;
  urgencia: number;
  causa: Ref | null;
  terceiro: Ref | null;
  chamado_pai_id: number | null;
  resolvido_primeiro_contato: boolean;
  agendamento_inicio: string | null;
  agendamento_fim: string | null;
  primeiro_atendimento_em: string | null;
  resolvido_em: string | null;
  cancelado_em: string | null;
  interacoes: Interacao[];
  anexos: Anexo[];
  campos_extras: CampoExtraValor[];
  aprovacoes: Aprovacao[];
  comentarios: Comentario[];
  logs: LogChamado[];
}

/* ---------- Cadastros usados nas telas de chamado ---------- */

export interface StatusCadastro extends Cadastro {
  situacao: Situacao;
  inicial: boolean;
  pausa_sla: boolean;
  encerra: boolean;
  frase_padrao: string | null;
  cor: string | null;
  ordem: number;
}

export interface FrasePronta extends Cadastro {
  texto: string;
  auto_categoria_id: number | null;
}

export interface SubCategoria extends Cadastro {
  categoria_id: number;
  categoria_nome: string;
}

export interface ItemMatriz {
  impacto: number;
  urgencia: number;
  prioridade: PrioridadeRef;
}

/** Item do catálogo (auto-categoria ativa) para abrir chamado. */
/** T = texto, N = número, D = data, L = lista de opções */
export type TipoCampo = "T" | "N" | "D" | "L";

export interface CampoExtra {
  id: number;
  nome: string;
  tipo: TipoCampo;
  opcoes: string[];
  multipla: boolean;
  obrigatorio: boolean;
  ajuda: string | null;
  mascara: string | null;
}

export interface ItemCatalogo extends Ref {
  caminho: string[];
  descricao: string | null;
  catalogos: Ref[];
  /** área que resolve */
  grupo: Ref & { descricao: string | null; icone: string | null };
  /** setor da área (TI, Fiscal…); null = sem setor */
  setor: (Ref & { descricao: string | null; icone: string | null; ordem: number }) | null;
  prioridade: PrioridadeRef;
  impacto: number;
  urgencia: number;
  exige_anexo: boolean;
  campos_extras: CampoExtra[];
}

export interface Repeticao {
  abertos: number;
  finalizados_recentes: number;
  dias: number;
}

export interface CampoExtraValor {
  id: number;
  nome: string;
  /** lista múltipla: uma opção por linha */
  valor: string;
}

/* ---------- Indicadores (dashboard) ---------- */

export interface PeriodoIndicador {
  criados: number;
  finalizados: number;
}

export interface FatiaIndicador {
  id: number | null;
  nome: string;
  total: number;
  cor: string | null;
}

export interface MembroEquipe {
  id: number;
  nome: string;
  perfil: Perfil;
  em_aberto: number;
  atrasados: number;
  resolvidos_30_dias: number;
  tempo_medio_solucao_horas: number | null;
  sla_cumprido_pct: number | null;
}

export interface Indicadores {
  grupos_ids: number[];
  membros: MembroEquipe[];
  em_aberto: number;
  meus: number;
  na_fila: number;
  nao_categorizados: number;
  sla_vencido: number;
  hoje: PeriodoIndicador;
  ultimos_30_dias: PeriodoIndicador;
  anteriores_30_dias: PeriodoIndicador;
  tempo_medio_solucao_horas: number | null;
  por_mes: ({ mes: string } & PeriodoIndicador)[];
  por_status: FatiaIndicador[];
  por_prioridade: FatiaIndicador[];
  por_grupo: FatiaIndicador[];
  principais_assuntos: FatiaIndicador[];
}

/* ---------- SLA ---------- */

export type SituacaoSla = "no_prazo" | "em_risco" | "atrasado" | "pausado" | "cumprido" | "violado" | "cancelado";

/** Prazo do chamado inteiro (abertura até a solução). */
export interface SlaResumo {
  nome: string;
  /** prazo total, em minutos úteis */
  minutos: number;
  /** null enquanto pausado */
  prazo: string | null;
  cumprido_em: string | null;
  /** negativo = atrasado; null = chamado encerrado */
  restante_minutos: number | null;
  pausado: boolean;
  violado: boolean;
  situacao: SituacaoSla;
}

export interface SlaPrazo {
  id: number;
  nome: string;
  prioridade: { id: number; nome: string; cor: string | null };
  minutos: number;
  ativo: boolean;
}

export interface DiaExpediente {
  dia_semana: number;
  nome: string;
  aberto: boolean;
  inicio: string;
  fim: string;
}

export interface Feriado {
  id: number;
  data: string;
  nome: string;
}

export type TipoNotificacao =
  | "NOVO_CHAMADO"
  | "RESPOSTA"
  | "STATUS"
  | "COMENTARIO"
  | "TRANSFERENCIA"
  | "ASSUMIDO"
  | "MENCAO"
  | "SLA_VIOLADO"
  | "SLA_AVISO"
  | "LEMBRETE"
  | "APROVACAO";

export interface Notificacao {
  id: number;
  tipo: TipoNotificacao;
  texto: string;
  chamado_id: number;
  chamado_codigo: string;
  chamado_assunto: string;
  autor_nome: string | null;
  criado_em: string;
  lida: boolean;
}

export interface Notificacoes {
  itens: Notificacao[];
  nao_lidas: number;
  /** chegaram depois da última vez que o sino foi aberto (a bolinha) */
  nao_vistas: number;
}

export interface Aprovacao {
  id: number;
  aprovador: Ref;
  ordem: number;
  decisao: "A" | "R" | null; // null = pendente
  justificativa: string | null;
  criado_em: string;
  decidido_em: string | null;
  na_vez: boolean;
}

export interface MinhasAprovacoes {
  itens: { chamado: ChamadoItem; aprovacao: Aprovacao; pedido_por: string | null }[];
  pendentes: number;
}

export interface AgendaItem extends ChamadoItem {
  agendamento_inicio: string;
  agendamento_fim: string | null;
}

/* ---------- Tags ---------- */

export interface TagRef extends Ref {
  cor: string | null;
}

export interface Tag extends TagRef {
  ativo: boolean;
}

/* ---------- Visões salvas ---------- */

/** Os filtros de GET /chamados (sem paginação): o que uma visão guarda. */
export interface FiltrosLista {
  aba?: Aba | null;
  status_id?: number | null;
  grupo_id?: number | null;
  operador_id?: number | null;
  solicitante_id?: number | null;
  prioridade_id?: number | null;
  tag_id?: number[] | null;
  busca?: string | null;
}

export interface VisaoSalva {
  id: number;
  nome: string;
  compartilhada: boolean;
  filtros: FiltrosLista;
  criado_em: string;
}

/* ---------- Tokens de API ---------- */

export interface TokenApi {
  id: number;
  nome: string;
  prefixo: string;
  escopos: string[];
  expira_em: string | null;
  ultimo_uso_em: string | null;
  revogado_em: string | null;
  criado_em: string;
}

export interface TokenCriado extends TokenApi {
  /** aparece só na criação */
  token: string;
}

/* ---------- Webhooks ---------- */

export interface Webhook {
  id: number;
  nome: string;
  url: string;
  eventos: string[];
  ativo: boolean;
  criado_em: string;
}

export interface WebhookCriado extends Webhook {
  /** aparece só ao criar e ao trocar o segredo */
  segredo: string;
}

export type SituacaoEntrega = "PENDENTE" | "ENVIADA" | "FALHA";

export interface EntregaWebhook {
  id: number;
  webhook_id: number;
  evento: string;
  situacao: SituacaoEntrega;
  tentativas: number;
  proxima_tentativa_em: string | null;
  http_status: number | null;
  erro: string | null;
  criado_em: string;
  enviada_em: string | null;
}

/* ---------- Tarefas agendadas ---------- */

export type AcaoTarefa = "FECHAR" | "LEMBRETE";

export interface TarefaAgendada {
  id: number;
  nome: string;
  ativo: boolean;
  acao: AcaoTarefa;
  status: Ref;
  grupo: Ref | null;
  dias_parado: number;
  status_destino: Ref | null;
  causa: Ref | null;
  mensagem: string | null;
  limite_por_execucao: number;
  intervalo_minutos: number;
  proxima_execucao_em: string | null;
  ultima_execucao_em: string | null;
  ultima_quantidade: number | null;
  ultimo_erro: string | null;
  criado_em: string;
}

export interface ExecucaoTarefa {
  analisados: number;
  tratados: number;
  erros: number;
}

/* ---------- Auditoria ---------- */

export type AreaAuditoria = "CADASTROS" | "SLA" | "ACESSOS";
export type AcaoAuditoria = "CRIAR" | "ALTERAR" | "APAGAR";

export interface ItemAuditoria {
  id: number;
  criado_em: string;
  /** null = sistema */
  usuario: Ref | null;
  origem: "USUARIO" | "TOKEN" | "SISTEMA";
  area: AreaAuditoria;
  entidade: string;
  registro_id: string;
  rotulo: string | null;
  acao: AcaoAuditoria;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
}

export interface PaginaAuditoria {
  itens: ItemAuditoria[];
  total: number;
  pagina: number;
  tamanho: number;
}
