/**
 * O sino no topo: avisos da pessoa (resposta, transferência, menção, SLA vencido...).
 * Busca a cada 30 s; quando chega aviso novo, as listas de chamados também se atualizam.
 */
import {
  IconAlarm,
  IconAlertTriangle,
  IconChecklist,
  IconArrowsExchange,
  IconAt,
  IconBell,
  IconChecks,
  IconClockHour4,
  IconTrash,
  IconX,
  IconLock,
  IconMessage2,
  IconProgress,
  IconTicket,
  IconUserCheck,
  type Icon,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { api } from "@/api/client";
import type { Notificacoes, TipoNotificacao } from "@/api/tipos";
import { cn } from "@/ui/cn";
import { tempoRelativo } from "@/ui/formato";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA_VIVA } from "@/ui/movimento";

const CHAVE = ["notificacoes"];

const ICONE: Record<TipoNotificacao, { Icone: Icon; tom: string }> = {
  NOVO_CHAMADO: { Icone: IconTicket, tom: "bg-marca-500/12 text-marca-500" },
  RESPOSTA: { Icone: IconMessage2, tom: "bg-sky-500/12 text-sky-500" },
  STATUS: { Icone: IconProgress, tom: "bg-sky-500/12 text-sky-500" },
  COMENTARIO: { Icone: IconLock, tom: "bg-superficie-2 text-suave" },
  TRANSFERENCIA: {
    Icone: IconArrowsExchange,
    tom: "bg-amber-500/12 text-amber-500",
  },
  ASSUMIDO: { Icone: IconUserCheck, tom: "bg-emerald-500/12 text-emerald-500" },
  MENCAO: { Icone: IconAt, tom: "bg-fuchsia-500/12 text-fuchsia-500" },
  SLA_VIOLADO: { Icone: IconAlarm, tom: "bg-red-500/12 text-red-500" },
  SLA_AVISO: {
    Icone: IconAlertTriangle,
    tom: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
  },
  LEMBRETE: { Icone: IconClockHour4, tom: "bg-sky-500/12 text-sky-500" },
  APROVACAO: { Icone: IconChecklist, tom: "bg-amber-500/12 text-amber-600" },
};

/** Apaga um aviso (id) ou limpa o sino (sem id). Some da lista na hora. */
function useApagar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id?: number) =>
      api(id ? `/notificacoes/${id}` : "/notificacoes", { metodo: "DELETE" }),
    onMutate: (id?: number) => {
      qc.setQueryData<Notificacoes>(CHAVE, (atual) => {
        if (!atual) return atual;
        if (!id) return { itens: [], nao_lidas: 0, nao_vistas: 0 };
        const saiu = atual.itens.find((n) => n.id === id);
        return {
          itens: atual.itens.filter((n) => n.id !== id),
          nao_lidas: atual.nao_lidas - (saiu && !saiu.lida ? 1 : 0),
          nao_vistas: atual.nao_vistas,
        };
      });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: CHAVE }),
  });
}

/** Marca como lidas (todas, algumas ou as de um chamado) e atualiza o sino. */
export function useMarcarLidas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (corpo: { ids?: number[]; chamado_id?: number }) =>
      api("/notificacoes/lidas", { metodo: "POST", corpo }),
    onSuccess: () => qc.invalidateQueries({ queryKey: CHAVE }),
  });
}

function useNotificacoes() {
  return useQuery({
    queryKey: CHAVE,
    queryFn: () => api<Notificacoes>("/notificacoes"),
    refetchInterval: 15_000,
  });
}

/** Abriu o sino: o que está nele foi visto (a bolinha some na hora). */
function useMarcarVistas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/notificacoes/vistas", { metodo: "POST" }),
    onMutate: () =>
      qc.setQueryData<Notificacoes>(CHAVE, (atual) =>
        atual ? { ...atual, nao_vistas: 0 } : atual,
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: CHAVE }),
  });
}

/** Com o chamado aberto na tela, os avisos dele já foram vistos. */
export function useLerAvisosDoChamado(chamadoId: number) {
  const { data } = useNotificacoes();
  const { mutate } = useMarcarLidas();
  const pendente = Boolean(
    data?.itens.some((n) => n.chamado_id === chamadoId && !n.lida),
  );
  useEffect(() => {
    if (pendente) mutate({ chamado_id: chamadoId });
  }, [pendente, chamadoId, mutate]);
}

export function Sino() {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const navegar = useNavigate();
  const qc = useQueryClient();
  const marcar = useMarcarLidas();
  const apagar = useApagar();
  const vistas = useMarcarVistas();

  const { data } = useNotificacoes();
  const naoLidas = data?.nao_lidas ?? 0;
  const naoVistas = data?.nao_vistas ?? 0;

  // aviso novo = algo mudou nos chamados: atualiza listas e contadores
  const anterior = useRef<number | null>(null);
  useEffect(() => {
    const topo = data?.itens[0]?.id ?? 0;
    if (anterior.current !== null && topo > anterior.current) {
      qc.invalidateQueries({ queryKey: ["chamados"] });
      qc.invalidateQueries({ queryKey: ["aprovacoes"] });
    }
    anterior.current = topo;
  }, [data, qc]);

  // fecha ao clicar fora ou com Esc
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) =>
      !caixa.current?.contains(e.target as Node) && setAberto(false);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  function abrirChamado(id: number, chamadoId: number, lida: boolean) {
    if (!lida) marcar.mutate({ ids: [id] });
    setAberto(false);
    navegar(`/chamados/${chamadoId}`);
  }

  return (
    <div ref={caixa} className="relative">
      <motion.button
        type="button"
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.9 }}
        transition={MOLA_VIVA}
        aria-label={
          naoVistas
            ? `Notificações: ${naoVistas} novas`
            : naoLidas
              ? `Notificações: ${naoLidas} não lidas`
              : "Notificações"
        }
        title="Notificações"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={() => {
          if (!aberto && naoVistas > 0) vistas.mutate();
          setAberto((a) => !a);
        }}
        className={cn(
          "relative inline-flex size-9 items-center justify-center rounded-xl text-suave transition-colors hover:bg-superficie-2 hover:text-texto",
          aberto && "bg-superficie-2 text-texto",
        )}
      >
        <IconBell size={18} />
        <AnimatePresence>
          {/* bolinha: aviso que chegou e ainda não foi visto no sino (pulsa para chamar atenção) */}
          {naoVistas > 0 && (
            <motion.span
              key="bolinha"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              transition={MOLA_VIVA}
              className="absolute -top-0.5 -right-0.5 grid size-4"
            >
              <span className="absolute inset-0 animate-ping rounded-full bg-red-500/60" />
              <span className="relative grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] leading-none font-semibold text-white ring-2 ring-fundo">
                {naoVistas > 9 ? "9+" : naoVistas}
              </span>
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      <AnimatePresence>
        {aberto && (
          <motion.div
            role="dialog"
            aria-label="Notificações"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { duration: DURACAO.micro, ease: EASE_SAIDA },
            }}
            exit={{
              opacity: 0,
              y: -4,
              transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
            }}
            className="absolute top-full right-0 z-40 mt-2 w-[min(24rem,calc(100vw-2rem))] origin-top-right overflow-hidden rounded-2xl border border-borda bg-superficie shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-borda px-4 py-3">
              <p className="text-sm font-semibold">Notificações</p>
              <div className="flex items-center gap-1">
                {naoLidas > 0 && (
                  <button
                    type="button"
                    onClick={() => marcar.mutate({})}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-suave hover:bg-superficie-2 hover:text-texto"
                  >
                    <IconChecks size={14} />
                    Marcar como lidas
                  </button>
                )}
                {Boolean(data?.itens.length) && (
                  <button
                    type="button"
                    onClick={() => apagar.mutate(undefined)}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-suave hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <IconTrash size={14} />
                    Limpar tudo
                  </button>
                )}
              </div>
            </div>

            <div
              data-lenis-prevent
              className="max-h-[min(28rem,70vh)] overflow-y-auto overscroll-contain"
            >
              {!data?.itens.length ? (
                <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-suave">
                  <IconBell size={22} className="opacity-60" />
                  Nenhuma notificação por enquanto.
                </div>
              ) : (
                <ul className="divide-y divide-borda">
                  {data.itens.map((n) => {
                    const { Icone, tom } = ICONE[n.tipo] ?? ICONE.RESPOSTA;
                    return (
                      <li key={n.id} className="group relative">
                        <button
                          type="button"
                          onClick={() =>
                            abrirChamado(n.id, n.chamado_id, n.lida)
                          }
                          className={cn(
                            "flex w-full gap-3 py-3 pr-11 pl-4 text-left transition-colors hover:bg-superficie-2",
                            !n.lida && "bg-marca-500/[0.04]",
                          )}
                        >
                          <span
                            className={cn(
                              "grid size-8 shrink-0 place-items-center rounded-lg",
                              tom,
                            )}
                          >
                            <Icone size={16} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className={cn(
                                "block text-sm",
                                n.lida ? "text-suave" : "font-medium",
                              )}
                            >
                              {n.texto}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-suave">
                              <span className="font-mono">
                                #{n.chamado_codigo}
                              </span>{" "}
                              · {n.chamado_assunto}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-suave">
                              {tempoRelativo(n.criado_em)}
                            </span>
                          </span>
                          {!n.lida && (
                            <span
                              aria-label="não lida"
                              className="mt-1.5 size-2 shrink-0 rounded-full bg-marca-500"
                            />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => apagar.mutate(n.id)}
                          aria-label="Apagar notificação"
                          title="Apagar notificação"
                          className="absolute top-2.5 right-2 grid size-7 place-items-center rounded-md text-suave opacity-0 transition group-hover:opacity-100 hover:bg-rose-500/10 hover:text-rose-600 focus-visible:opacity-100 dark:hover:text-rose-400"
                        >
                          <IconX size={14} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
