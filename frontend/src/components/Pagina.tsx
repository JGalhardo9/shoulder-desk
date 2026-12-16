import { IconAlertTriangle } from "@tabler/icons-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";

import { cn } from "@/ui/cn";
import { MarcaLogo } from "@/ui/Logo";
import { cascata, surgir } from "@/ui/movimento";

/**
 * Moldura padrão de página. Staging: o título entra primeiro, depois o conteúdo
 * em cascata — o olho lê na ordem certa.
 */
export function Pagina({
  titulo,
  descricao,
  acoes,
  children,
}: {
  titulo: string;
  descricao?: ReactNode;
  acoes?: ReactNode;
  children: ReactNode;
}) {
  return (
    <motion.div
      variants={cascata}
      initial="oculto"
      animate="visivel"
      className="flex flex-col gap-6"
    >
      <motion.header
        variants={surgir}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">
            {titulo}
          </h1>
          {descricao && <p className="mt-1 text-sm text-suave">{descricao}</p>}
        </div>
        {acoes}
      </motion.header>
      {children}
    </motion.div>
  );
}

/** Bloco que entra junto com a cascata da página. */
export function Bloco({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <motion.div variants={surgir} className={className}>
      {children}
    </motion.div>
  );
}

/** Cartão com a borda e a superfície do tema. */
export function Cartao({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-borda bg-superficie shadow-sm shadow-black/5",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Carregando a tela inteira: a marca "respira" (melhor que um spinner genérico). */
export function Carregando({ telaCheia }: { telaCheia?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Carregando"
      className={cn(
        "flex items-center justify-center",
        telaCheia ? "h-dvh" : "py-16",
      )}
    >
      <MarcaLogo
        animacao="carregando"
        className="size-14 drop-shadow-[0_10px_24px_rgba(109,93,252,0.4)]"
      />
    </div>
  );
}

export function ErroCarregar({ erro }: { erro: Error }) {
  return (
    <motion.div
      variants={surgir}
      initial="oculto"
      animate="visivel"
      role="alert"
      className="flex items-start gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/8 p-4"
    >
      <IconAlertTriangle size={20} className="mt-0.5 shrink-0 text-rose-500" />
      <div className="text-sm">
        <p className="font-semibold">Não foi possível carregar</p>
        <p className="mt-0.5 text-suave">{erro.message}</p>
      </div>
    </motion.div>
  );
}
