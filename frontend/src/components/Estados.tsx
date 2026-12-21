/** Estados de lista comuns às telas: carregando (esqueleto) e vazio. */
import type { Icon } from "@tabler/icons-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";

import { MOLA_VIVA } from "@/ui/movimento";

export function EsqueletoLista({ linhas = 4 }: { linhas?: number }) {
  return (
    <div className="flex flex-col gap-3 p-5" aria-busy="true" aria-label="Carregando">
      {Array.from({ length: linhas }).map((_, i) => (
        <div key={i} className="esqueleto h-10 rounded-xl" style={{ width: `${100 - i * 7}%` }} />
      ))}
    </div>
  );
}

export function ListaVazia({ icone: Icone, titulo, texto, acao }: { icone: Icon; titulo: string; texto?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <motion.span
        initial={{ scale: 0.6, rotate: -12, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ ...MOLA_VIVA, delay: 0.1 }}
        className="flex size-12 items-center justify-center rounded-2xl bg-superficie-2 text-suave"
      >
        <Icone size={24} />
      </motion.span>
      <div>
        <p className="font-medium">{titulo}</p>
        {texto && <p className="mt-1 max-w-sm text-sm text-suave">{texto}</p>}
      </div>
      {acao}
    </div>
  );
}

/** Erro devolvido pela API dentro de um formulário (perto dos campos, não só num aviso que some). */
export function ErroFormulario({ mensagem }: { mensagem: string | null | undefined }) {
  if (!mensagem) return null;
  return (
    <p role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/8 px-3 py-2.5 text-sm text-rose-600 dark:text-rose-300">
      {mensagem}
    </p>
  );
}
