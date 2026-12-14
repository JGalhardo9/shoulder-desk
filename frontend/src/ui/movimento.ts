/**
 * Vocabulário de movimento do app — todo componente anima com estes valores,
 * para que tudo se mova "do mesmo jeito" (consistência).
 *
 * Princípios aplicados (ver MOVIMENTO.md):
 * - Timing: micro-interações 120–200 ms, entradas 250–400 ms; nada passa de ~0,6 s.
 * - Slow in / slow out: entra rápido e assenta devagar (EASE_SAIDA); sai acelerando.
 * - Molas para coisas "físicas" (interruptor, indicador do menu): têm follow-through
 *   e um leve overshoot, sem quicar à toa.
 * - Offset & delay: itens de uma lista entram em cascata curta (ESCALONAMENTO).
 */
import type { Transition, Variants } from "motion/react";

export const DURACAO = { micro: 0.15, base: 0.25, entrada: 0.4 } as const;

export const EASE_SAIDA = [0.22, 1, 0.36, 1] as const;
export const EASE_ENTRADA = [0.64, 0, 0.78, 0] as const;

/** Mola firme: responde rápido, assenta sem quicar (indicadores, pílulas). */
export const MOLA: Transition = { type: "spring", stiffness: 500, damping: 38, mass: 0.8 };
/** Mola com um pouco de overshoot (follow-through): interruptores, ícones. */
export const MOLA_VIVA: Transition = { type: "spring", stiffness: 520, damping: 24, mass: 0.7 };

export const ESCALONAMENTO = 0.045;

/** Entrada padrão de bloco: sobe 8 px e aparece. */
export const surgir: Variants = {
  oculto: { opacity: 0, y: 8 },
  visivel: { opacity: 1, y: 0, transition: { duration: DURACAO.entrada, ease: EASE_SAIDA } },
  saindo: { opacity: 0, y: -4, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } },
};

/** Container que entra em cascata (offset & delay). */
export const cascata: Variants = {
  oculto: {},
  visivel: { transition: { staggerChildren: ESCALONAMENTO } },
};

export function prefereMenosMovimento(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
