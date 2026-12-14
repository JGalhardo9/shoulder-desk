/** Cadastros simples (Id, Nome, Ativo): todos usam a mesma tela. Chave = rota da API. */
export const CADASTROS_SIMPLES: Record<string, { titulo: string; singular: string }> = {
  categorias: { titulo: "Categorias", singular: "categoria" },
  tipos: { titulo: "Tipos", singular: "tipo" },
  canais: { titulo: "Canais", singular: "canal" },
  "tipos-ocorrencia": { titulo: "Tipos de ocorrência", singular: "tipo de ocorrência" },
  "formas-atendimento": { titulo: "Formas de atendimento", singular: "forma de atendimento" },
  causas: { titulo: "Causas", singular: "causa" },
  grupos: { titulo: "Grupos", singular: "grupo" },
  terceiros: { titulo: "Terceiros", singular: "terceiro" },
  catalogos: { titulo: "Catálogos", singular: "catálogo" },
};
