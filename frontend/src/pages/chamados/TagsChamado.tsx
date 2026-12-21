/**
 * Tags do chamado (só operadores): mostra as aplicadas, tira com o "x" e aplica uma das
 * cadastradas. Cada mudança entra no histórico do chamado (TAG_ADICIONADA / TAG_REMOVIDA).
 */
import { IconX } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";

import { api } from "@/api/client";
import { useTags } from "@/api/opcoes";
import type { ChamadoDetalhe, TagRef } from "@/api/tipos";
import { useAtualizarChamado } from "@/pages/chamados/comum";
import { SeloTag } from "@/pages/chamados/visual";
import { useAvisos } from "@/ui/Avisos";
import { MOLA_VIVA } from "@/ui/movimento";
import { Selecao } from "@/ui/Selecao";

export function TagsChamado({ chamado }: { chamado: ChamadoDetalhe }) {
  const tags = useTags();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);

  const mudar = useMutation({
    mutationFn: ({ tag, adicionar }: { tag: TagRef; adicionar: boolean }) =>
      adicionar
        ? api<TagRef[]>(`/chamados/${chamado.id}/tags`, { metodo: "POST", corpo: { tag_id: tag.id } })
        : api<TagRef[]>(`/chamados/${chamado.id}/tags/${tag.id}`, { metodo: "DELETE" }),
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível mudar a tag", mensagem: erro.message }),
    onSettled: atualizar,
  });

  const aplicadas = new Set(chamado.tags.map((t) => t.id));
  const disponiveis = (tags.data ?? []).filter((t) => !aplicadas.has(t.id));

  return (
    <div className="flex flex-col gap-2.5">
      {chamado.tags.length === 0 ? (
        <p className="text-sm text-suave">Sem tags.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label="Tags aplicadas">
          <AnimatePresence initial={false}>
            {chamado.tags.map((t) => (
              <motion.li key={t.id} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={MOLA_VIVA}>
                <SeloTag tag={t} className="py-1 pr-0.5 text-xs">
                  <button
                    type="button"
                    aria-label={`Tirar a tag ${t.nome}`}
                    title={`Tirar a tag ${t.nome}`}
                    disabled={mudar.isPending}
                    onClick={() => mudar.mutate({ tag: t, adicionar: false })}
                    className="rounded p-0.5 text-suave hover:bg-superficie hover:text-texto disabled:opacity-50"
                  >
                    <IconX size={12} />
                  </button>
                </SeloTag>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      {tags.error ? (
        <p className="text-xs text-rose-500">Não foi possível carregar as tags.</p>
      ) : (
        disponiveis.length > 0 && (
          <Selecao
            aria-label="Aplicar uma tag"
            compacto
            vazio="+ Aplicar tag"
            value=""
            disabled={mudar.isPending}
            onChange={(e) => {
              const tag = disponiveis.find((t) => String(t.id) === e.currentTarget.value);
              if (tag) mudar.mutate({ tag, adicionar: true });
            }}
            opcoes={disponiveis.map((t) => ({ valor: t.id, rotulo: t.nome }))}
          />
        )
      )}
    </div>
  );
}
