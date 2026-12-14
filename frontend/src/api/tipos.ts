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
