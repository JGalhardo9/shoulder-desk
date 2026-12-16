import { useQueryClient } from "@tanstack/react-query";

/** Depois de qualquer ação no chamado: recarrega o detalhe, a lista e os contadores. */
export function useAtualizarChamado(id: number) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["chamado", id] }),
      queryClient.invalidateQueries({ queryKey: ["chamados"] }),
      queryClient.invalidateQueries({ queryKey: ["aprovacoes"] }),
    ]);
}

export const LIMITE_ANEXO_BYTES = 20 * 1024 * 1024;
