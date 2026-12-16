/**
 * Marca do ShoulderDesk: um bilhete de chamado (com picote e os recortes laterais)
 * levemente inclinado, com o ✓ de resolvido e o pontinho de aviso no canto.
 * O mesmo desenho está em public/favicon.svg (ícone da aba).
 */
import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";

import { cn } from "@/ui/cn";

type Animacao = "nenhuma" | "entrada" | "carregando";

export function MarcaLogo({
  className,
  animacao = "nenhuma",
}: {
  className?: string;
  animacao?: Animacao;
}) {
  const id = useId().replace(/:/g, "");
  const parado = Boolean(useReducedMotion());
  const anima = !parado && animacao !== "nenhuma";
  const carregando = anima && animacao === "carregando";

  return (
    <svg
      viewBox="0 0 48 48"
      role="img"
      aria-label="ShoulderDesk"
      className={cn("size-9 shrink-0 overflow-visible", className)}
    >
      <defs>
        <linearGradient id={`${id}-fundo`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a194ff" />
          <stop offset="0.5" stopColor="#6d5dfc" />
          <stop offset="1" stopColor="#c026d3" />
        </linearGradient>
        <linearGradient id={`${id}-brilho`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id={`${id}-bilhete`}>
          <rect x="8" y="15" width="32" height="19" rx="4" fill="#fff" />
          <circle cx="8" cy="24.5" r="3.4" fill="#000" />
          <circle cx="40" cy="24.5" r="3.4" fill="#000" />
        </mask>
      </defs>

      {/* azulejo */}
      <rect width="48" height="48" rx="14" fill={`url(#${id}-fundo)`} />
      <rect width="48" height="48" rx="14" fill={`url(#${id}-brilho)`} />

      {/* bilhete */}
      <motion.g
        style={{ transformOrigin: "24px 24.5px" }}
        initial={anima ? { rotate: -40, scale: 0.4, opacity: 0 } : false}
        animate={
          carregando
            ? { rotate: [-10, -4, -10], scale: [1, 1.06, 1], opacity: 1 }
            : { rotate: -10, scale: 1, opacity: 1 }
        }
        transition={
          carregando
            ? { duration: 1.4, repeat: Infinity, ease: "easeInOut" }
            : { type: "spring", stiffness: 260, damping: 16, delay: 0.1 }
        }
      >
        <rect
          x="8"
          y="15"
          width="32"
          height="19"
          fill="#fff"
          mask={`url(#${id}-bilhete)`}
        />
        {/* picote */}
        <line
          x1="17.5"
          y1="17.6"
          x2="17.5"
          y2="31.4"
          stroke="#6d5dfc"
          strokeOpacity="0.55"
          strokeWidth="1.6"
          strokeDasharray="2 2.1"
          strokeLinecap="round"
        />
        {/* canhoto */}
        <circle cx="12.9" cy="24.5" r="1.7" fill="#6d5dfc" fillOpacity="0.45" />
        {/* resolvido */}
        <motion.path
          d="M23.4 24.8 L26.8 28.1 L33.6 21"
          fill="none"
          stroke="#6d5dfc"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={anima ? { pathLength: 0 } : false}
          animate={carregando ? { pathLength: [0, 1, 1] } : { pathLength: 1 }}
          transition={
            carregando
              ? { duration: 1.4, repeat: Infinity, times: [0, 0.5, 1] }
              : { duration: 0.5, delay: 0.45, ease: "easeOut" }
          }
        />
      </motion.g>

      {/* aviso */}
      <motion.circle
        cx="38.5"
        cy="10"
        r="4.6"
        fill="#fbbf24"
        stroke="#fff"
        strokeWidth="2.2"
        style={{ transformOrigin: "38.5px 10px" }}
        initial={anima ? { scale: 0 } : false}
        animate={carregando ? { scale: [1, 1.25, 1] } : { scale: 1 }}
        transition={
          carregando
            ? { duration: 1.4, repeat: Infinity, ease: "easeInOut" }
            : { type: "spring", stiffness: 500, damping: 14, delay: 0.75 }
        }
      />
    </svg>
  );
}

/** Marca + nome. "claro" = sobre fundo escuro/colorido (painel do login). */
export function Logo({
  className,
  tamanho = "md",
  tom = "padrao",
  animacao,
}: {
  className?: string;
  tamanho?: "md" | "lg";
  tom?: "padrao" | "claro";
  animacao?: Animacao;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <MarcaLogo
        animacao={animacao}
        className={cn(
          tamanho === "lg" ? "size-10" : "size-9",
          "drop-shadow-[0_6px_14px_rgba(109,93,252,0.35)]",
        )}
      />
      <span
        className={cn(
          "leading-none tracking-tight",
          tamanho === "lg" ? "text-lg" : "text-[15px]",
        )}
      >
        <span className="font-semibold">Shoulder</span>
        <span
          className={cn(
            "bg-clip-text font-bold text-transparent",
            tom === "claro"
              ? "bg-gradient-to-r from-fuchsia-200 to-sky-200"
              : "bg-gradient-to-r from-marca-400 to-fuchsia-500",
          )}
        >
          Desk
        </span>
      </span>
    </span>
  );
}
