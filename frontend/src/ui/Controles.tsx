import { motion } from "motion/react";
import { useId, type ReactNode } from "react";

import { cn } from "@/ui/cn";
import { MOLA, MOLA_VIVA } from "@/ui/movimento";

/**
 * Interruptor liga/desliga. Squash & stretch: a bolinha estica ao ser pressionada
 * e corre com mola até o outro lado (follow-through).
 */
export function Interruptor({
  ligado,
  aoMudar,
  rotulo,
  desabilitado,
}: {
  ligado: boolean;
  aoMudar: (valor: boolean) => void;
  rotulo: string;
  desabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligado}
      aria-label={rotulo}
      title={rotulo}
      disabled={desabilitado}
      onClick={() => aoMudar(!ligado)}
      className={cn(
        "group relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200",
        ligado ? "bg-marca-500" : "bg-borda-forte",
        ligado ? "justify-end" : "justify-start",
        "disabled:opacity-50",
      )}
    >
      <motion.span
        layout
        transition={MOLA_VIVA}
        whileTap={{ width: 24 }}
        className="block h-5 w-5 rounded-full bg-white shadow-md shadow-black/20"
      />
    </button>
  );
}

/**
 * Escolha entre poucas opções. A pílula de destaque desliza de uma opção para a
 * outra (continuidade): o olho acompanha a mudança em vez de procurá-la.
 */
export function Segmentado<T extends string>({
  valor,
  aoMudar,
  opcoes,
  rotulo,
}: {
  valor: T;
  aoMudar: (valor: T) => void;
  opcoes: { valor: T; rotulo: string }[];
  rotulo: string;
}) {
  const grupo = useId();
  return (
    <div role="radiogroup" aria-label={rotulo} className="inline-flex rounded-xl border border-borda bg-superficie p-1">
      {opcoes.map((o) => {
        const ativo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={ativo}
            onClick={() => aoMudar(o.valor)}
            className={cn(
              "relative h-8 rounded-lg px-3 text-xs font-medium transition-colors duration-150",
              ativo ? "text-texto" : "text-suave hover:text-texto",
            )}
          >
            {ativo && (
              <motion.span
                layoutId={`pilula-${grupo}`}
                transition={MOLA}
                className="absolute inset-0 rounded-lg bg-superficie-2 shadow-sm ring-1 ring-borda-forte"
              />
            )}
            <span className="relative">{o.rotulo}</span>
          </button>
        );
      })}
    </div>
  );
}

const CORES_SELO = {
  verde: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 ring-emerald-500/20",
  cinza: "bg-superficie-2 text-suave ring-borda",
  marca: "bg-marca-500/12 text-marca-600 dark:text-marca-300 ring-marca-500/25",
  amarelo: "bg-amber-500/12 text-amber-700 dark:text-amber-300 ring-amber-500/25",
};

/** Etiqueta pequena (situação, ambiente…). Sempre com texto: nunca só a cor. */
export function Selo({
  cor = "cinza",
  ponto,
  children,
}: {
  cor?: keyof typeof CORES_SELO;
  ponto?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
        CORES_SELO[cor],
      )}
    >
      {ponto && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/**
 * Escolha de várias opções em fichas (o mesmo visual das equipes em Acessos).
 * Cada ficha é um botão com aria-pressed: funciona no teclado e no leitor de tela.
 */
export function Fichas<T extends string | number>({
  opcoes,
  marcados,
  aoMudar,
  rotulo,
}: {
  opcoes: { valor: T; rotulo: string; dica?: string }[];
  marcados: T[];
  aoMudar: (valores: T[]) => void;
  rotulo: string;
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-2">
      {opcoes.map((o) => {
        const marcado = marcados.includes(o.valor);
        return (
          <motion.button
            key={o.valor}
            type="button"
            aria-pressed={marcado}
            title={o.dica}
            whileTap={{ scale: 0.94 }}
            transition={MOLA_VIVA}
            onClick={() => aoMudar(marcado ? marcados.filter((v) => v !== o.valor) : [...marcados, o.valor])}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              marcado
                ? "border-marca-500/70 bg-marca-500/12 text-marca-600 dark:text-marca-300"
                : "border-borda text-suave hover:border-borda-forte hover:text-texto",
            )}
          >
            {marcado ? "✓ " : ""}
            {o.rotulo}
          </motion.button>
        );
      })}
    </div>
  );
}
