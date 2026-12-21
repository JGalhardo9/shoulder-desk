/** Peças visuais dos chamados: selos de status e prioridade, código. */
import { IconCircleCheck, IconCircleX, IconPlayerPause, IconPlayerPlay } from "@tabler/icons-react";

import type { ReactNode } from "react";

import { NOME_SITUACAO, type PrioridadeRef, type Situacao, type StatusRef, type TagRef } from "@/api/tipos";
import { cn } from "@/ui/cn";

/* Estado do chamado: cor + ícone + texto (nunca só a cor). */
export const TOM_SITUACAO: Record<Situacao, { classe: string; Icone: typeof IconPlayerPlay }> = {
  A: { classe: "bg-sky-500/12 text-sky-700 ring-sky-500/25 dark:text-sky-300", Icone: IconPlayerPlay },
  P: { classe: "bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:text-amber-300", Icone: IconPlayerPause },
  F: { classe: "bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300", Icone: IconCircleCheck },
  C: { classe: "bg-superficie-2 text-suave ring-borda-forte", Icone: IconCircleX },
};

export function SeloStatus({ status, className }: { status: StatusRef; className?: string }) {
  const { classe, Icone } = TOM_SITUACAO[status.situacao];
  return (
    <span
      title={`${status.nome} — ${NOME_SITUACAO[status.situacao]}`}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset",
        classe,
        className,
      )}
    >
      <Icone size={12} className="shrink-0" />
      <span className="truncate">{status.nome}</span>
    </span>
  );
}

/** Prioridade: barrinhas (1 = crítica tem 5 cheias) + nome. A cor vem do cadastro. */
export function SeloPrioridade({ prioridade, compacto }: { prioridade: PrioridadeRef; compacto?: boolean }) {
  const cheias = Math.max(1, 6 - prioridade.id);
  const cor = prioridade.cor ?? "var(--color-marca-500)";
  return (
    <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap" title={`Prioridade ${prioridade.nome}`}>
      <span className="flex items-end gap-[2px]" aria-hidden>
        {[1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            className="w-[3px] rounded-full"
            style={{ height: 4 + n * 2, background: n <= cheias ? cor : "var(--borda-forte)" }}
          />
        ))}
      </span>
      <span className={compacto ? "sr-only" : ""}>{prioridade.nome}</span>
    </span>
  );
}

export function Codigo({ codigo, className }: { codigo: string; className?: string }) {
  return <span className={cn("font-mono text-[12.5px] tracking-tight text-suave", className)}>#{codigo}</span>;
}

/** Tag do chamado: pontinho na cor cadastrada + nome (a cor nunca vem sozinha). */
export function SeloTag({ tag, className, children }: { tag: TagRef; className?: string; children?: ReactNode }) {
  return (
    <span
      title={`Tag ${tag.nome}`}
      className={cn(
        "inline-flex max-w-full items-center gap-1.5 rounded-md bg-superficie-2 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-borda ring-inset",
        className,
      )}
    >
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: tag.cor ?? "var(--borda-forte)" }} />
      <span className="truncate">{tag.nome}</span>
      {children}
    </span>
  );
}
