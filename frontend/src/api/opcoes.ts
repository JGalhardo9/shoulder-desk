/**
 * Listas de apoio (status, grupos, causas…) usadas nos filtros e formulários.
 * Mudam pouco: ficam 5 minutos em cache.
 */
import { useQuery } from "@tanstack/react-query";

import { api } from "@/api/client";
import type { Cadastro, Tag, FrasePronta, ItemCatalogo, ItemMatriz, PrioridadeRef, StatusCadastro, SubCategoria, Usuario } from "@/api/tipos";

const CINCO_MIN = 5 * 60_000;

function useLista<T>(caminho: string, params: Record<string, string | number | boolean | undefined> = {}, ativo = true) {
  return useQuery({
    queryKey: ["opcoes", caminho, params],
    queryFn: () => api<T[]>(caminho, { params }),
    staleTime: CINCO_MIN,
    enabled: ativo,
  });
}

export const useStatus = () => useLista<StatusCadastro>("/status", { ativo: true });
export const usePrioridades = () => useLista<PrioridadeRef>("/prioridades");
export const useMatriz = () => useLista<ItemMatriz>("/prioridades/matriz");
export const useCadastroAtivo = (recurso: string, ativo = true) => useLista<Cadastro>(`/${recurso}`, { ativo: true }, ativo);
/** Todas as causas (inclusive inativas): o histórico mostra causas antigas pelo nome. */
export const useCausas = () => useLista<Cadastro>("/causas");
export const useSubCategorias = (categoriaId: number | null) =>
  useLista<SubCategoria>("/sub-categorias", { categoria_id: categoriaId ?? undefined, ativo: true }, categoriaId != null);
export const useFrases = (autoCategoriaId: number | null) =>
  useLista<FrasePronta>("/frases-prontas", { auto_categoria_id: autoCategoriaId ?? undefined, ativo: true });

export const useCatalogo = () => useLista<ItemCatalogo>("/catalogo");
/** Usuários ativos (operador abrindo chamado em nome de alguém). */
export const useUsuarios = (ativo = true) => useLista<Usuario>("/usuarios", {}, ativo);

/** Operadores e administradores ativos (para transferir e mencionar). */
export function useOperadores(ativo = true) {
  const consulta = useLista<Usuario>("/usuarios", {}, ativo);
  return { ...consulta, data: consulta.data?.filter((u) => u.perfil !== "S") };
}

/** Tags ativas (aplicar no chamado e filtrar a lista). Só operadores. */
export const useTags = (ativo = true) => useLista<Tag>("/tags", { ativo: true }, ativo);
