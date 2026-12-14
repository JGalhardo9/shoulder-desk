import { IconLoader2 } from "@tabler/icons-react";
import { motion, type HTMLMotionProps } from "motion/react";
import type { ReactNode } from "react";
import { Link, type LinkProps } from "react-router";

import { cn } from "@/ui/cn";
import { MOLA_VIVA } from "@/ui/movimento";

type Variante = "primario" | "secundario" | "fantasma" | "perigo";
type Tamanho = "sm" | "md";

const VARIANTES: Record<Variante, string> = {
  primario:
    "bg-marca-500 text-white shadow-[0_1px_0_0_rgb(255_255_255/0.15)_inset,0_8px_24px_-8px_rgb(109_93_252/0.6)] hover:bg-marca-600",
  secundario: "bg-superficie-2 text-texto border border-borda hover:border-borda-forte",
  fantasma: "text-suave hover:text-texto hover:bg-superficie-2",
  perigo: "bg-rose-500/10 text-rose-500 hover:bg-rose-500/20",
};

const TAMANHOS: Record<Tamanho, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
};

function classes(variante: Variante, tamanho: Tamanho, className?: string) {
  return cn(
    "relative inline-flex select-none items-center justify-center font-medium whitespace-nowrap",
    "transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50",
    VARIANTES[variante],
    TAMANHOS[tamanho],
    className,
  );
}

// Antecipação + squash: o botão "afunda" ao ser pressionado e volta com mola.
const toque = { whileHover: { y: -1 }, whileTap: { scale: 0.96, y: 0 }, transition: MOLA_VIVA };

interface PropsComuns {
  variante?: Variante;
  tamanho?: Tamanho;
  icone?: ReactNode;
}

export function Botao({
  variante = "primario",
  tamanho = "md",
  icone,
  carregando,
  className,
  children,
  disabled,
  ...resto
}: PropsComuns & HTMLMotionProps<"button"> & { carregando?: boolean; children?: ReactNode }) {
  return (
    <motion.button
      {...toque}
      className={classes(variante, tamanho, className)}
      disabled={disabled || carregando}
      aria-busy={carregando || undefined}
      {...resto}
    >
      {carregando ? <IconLoader2 size={16} className="animate-spin" /> : icone}
      {children}
    </motion.button>
  );
}

const LinkAnimado = motion.create(Link);

export function BotaoLink({
  variante = "secundario",
  tamanho = "md",
  icone,
  className,
  children,
  ...resto
}: PropsComuns &
  Omit<LinkProps, "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd"> & { children?: ReactNode }) {
  return (
    <LinkAnimado {...toque} className={classes(variante, tamanho, className)} {...resto}>
      {icone}
      {children}
    </LinkAnimado>
  );
}

/** Botão só com ícone (exige rótulo acessível). */
export function BotaoIcone({
  rotulo,
  className,
  children,
  ...resto
}: HTMLMotionProps<"button"> & { rotulo: string; children: ReactNode }) {
  return (
    <motion.button
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.9 }}
      transition={MOLA_VIVA}
      aria-label={rotulo}
      title={rotulo}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-xl text-suave transition-colors",
        "hover:bg-superficie-2 hover:text-texto",
        className,
      )}
      {...resto}
    >
      {children}
    </motion.button>
  );
}
