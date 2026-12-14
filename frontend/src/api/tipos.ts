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
  sla2_expira_em: string | null;
  total_interacoes: number;
  total_anexos: number;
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
  sla1_expira_em: string | null;
  agendamento_inicio: string | null;
  agendamento_fim: string | null;
  primeiro_atendimento_em: string | null;
  resolvido_em: string | null;
  cancelado_em: string | null;
  interacoes: Interacao[];
  anexos: Anexo[];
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
export interface ItemCatalogo extends Ref {
  caminho: string[];
  descricao: string | null;
  catalogos: Ref[];
  grupo: Ref;
  prioridade: PrioridadeRef;
  impacto: number;
  urgencia: number;
}
