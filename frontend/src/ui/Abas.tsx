import { motion } from "motion/react";
import { useId, type ReactNode } from "react";

import { cn } from "@/ui/cn";
import { MOLA } from "@/ui/movimento";
import { NumeroAnimado } from "@/ui/NumeroAnimado";

export interface Aba<T extends string> {
  valor: T;
  rotulo: string;
  icone?: ReactNode;
  total?: number;
}

/**
 * Abas com sublinhado que desliza até a aba escolhida (continuidade).
 * Os totais contam quando mudam (mudança de valor).
 */
export function Abas<T extends string>({
  abas,
  valor,
  aoMudar,
  rotulo,
  className,
}: {
  abas: Aba<T>[];
  valor: T;
  aoMudar: (v: T) => void;
  rotulo: string;
  className?: string;
}) {
  const grupo = useId();
  return (
    <div
      role="tablist"
      aria-label={rotulo}
      className={cn("flex gap-1 overflow-x-auto border-b border-borda [scrollbar-width:none]", className)}
    >
      {abas.map((a) => {
        const ativa = a.valor === valor;
        return (
          <button
            key={a.valor}
            role="tab"
            type="button"
            aria-selected={ativa}
            onClick={() => aoMudar(a.valor)}
            className={cn(
              "group relative isolate flex h-11 shrink-0 items-center gap-2 px-3 text-sm whitespace-nowrap transition-colors",
              ativa ? "font-medium text-texto" : "text-suave hover:text-texto",
            )}
          >
            {a.icone}
            {a.rotulo}
            {a.total !== undefined && (
              <span
                className={cn(
                  "min-w-6 rounded-full px-1.5 py-px text-center text-[11px] font-medium transition-colors",
                  ativa ? "bg-marca-500/15 text-marca-600 dark:text-marca-300" : "bg-superficie-2 text-suave",
                )}
              >
                <NumeroAnimado valor={a.total} />
              </span>
            )}
            {ativa && (
              <motion.span
                layoutId={`aba-${grupo}`}
                transition={MOLA}
                className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-marca-500"
              />
            )}
            <span className="absolute inset-x-1 inset-y-1.5 -z-10 rounded-lg transition-colors group-hover:bg-superficie-2" />
          </button>
        );
      })}
    </div>
  );
}
