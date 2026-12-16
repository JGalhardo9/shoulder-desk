/**
 * SLA nas telas: selo compacto (lista e topo do chamado) e detalhe no painel lateral.
 * Um prazo só, para o chamado inteiro. Estado sempre com ícone + texto, nunca só a cor.
 */
import {
  IconAlarm,
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleX,
  IconClockHour4,
  IconPlayerPause,
} from "@tabler/icons-react";
import { motion } from "motion/react";

import type { SituacaoSla, SlaResumo } from "@/api/tipos";
import { cn } from "@/ui/cn";
import { formatarDataHora } from "@/ui/formato";
import { DURACAO, EASE_SAIDA } from "@/ui/movimento";

/** "2h 15min", "45min", "50h". Sempre em horas: são horas úteis, "dias" confundiria com dias corridos. */
export function duracao(min: number): string {
  const m = Math.abs(Math.round(min));
  if (m < 60) return `${m}min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto ? `${h}h ${resto}min` : `${h}h`;
}

const TOM: Record<
  SituacaoSla,
  { classe: string; barra: string; Icone: typeof IconAlarm }
> = {
  no_prazo: {
    classe: "bg-sky-500/10 text-sky-700 ring-sky-500/25 dark:text-sky-300",
    barra: "bg-sky-500",
    Icone: IconClockHour4,
  },
  em_risco: {
    classe:
      "bg-amber-500/12 text-amber-700 ring-amber-500/30 dark:text-amber-300",
    barra: "bg-amber-500",
    Icone: IconAlarm,
  },
  atrasado: {
    classe: "bg-red-500/12 text-red-700 ring-red-500/30 dark:text-red-300",
    barra: "bg-red-500",
    Icone: IconAlertTriangle,
  },
  pausado: {
    classe: "bg-superficie-2 text-suave ring-borda-forte",
    barra: "bg-borda-forte",
    Icone: IconPlayerPause,
  },
  cumprido: {
    classe:
      "bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300",
    barra: "bg-emerald-500",
    Icone: IconCircleCheck,
  },
  violado: {
    classe: "bg-red-500/10 text-red-700 ring-red-500/25 dark:text-red-300",
    barra: "bg-red-500",
    Icone: IconCircleX,
  },
  cancelado: {
    classe: "bg-superficie-2 text-suave ring-borda-forte",
    barra: "bg-borda-forte",
    Icone: IconCircleX,
  },
};

/** Texto curto do estado do prazo. */
export function textoSla(r: SlaResumo): string {
  const resto = r.restante_minutos ?? 0;
  switch (r.situacao) {
    case "no_prazo":
    case "em_risco":
      return `Restam ${duracao(resto)}`;
    case "atrasado":
      return `Atrasado ${duracao(resto)}`;
    case "pausado":
      return resto < 0
        ? `Pausado · atrasado ${duracao(resto)}`
        : `Pausado · restam ${duracao(resto)}`;
    case "cumprido":
      return "Resolvido no prazo";
    case "violado":
      return "Resolvido fora do prazo";
    case "cancelado":
      return "Cancelado";
  }
}

export function SeloSla({
  resumo,
  className,
}: {
  resumo: SlaResumo;
  className?: string;
}) {
  const { classe, Icone } = TOM[resumo.situacao];
  return (
    <span
      title={`${resumo.nome}: ${textoSla(resumo)}${resumo.prazo ? ` (prazo ${formatarDataHora(resumo.prazo)})` : ""}`}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset",
        classe,
        className,
      )}
    >
      <Icone size={12} className="shrink-0" />
      <span className="truncate">
        <span className="opacity-70">SLA:</span> {textoSla(resumo)}
      </span>
    </span>
  );
}

/** Seção do painel lateral: situação, barra de quanto do prazo já foi usado e datas. */
export function DetalheSla({ resumo: r }: { resumo: SlaResumo }) {
  const { classe, barra, Icone } = TOM[r.situacao];
  // quanto do prazo já foi usado (cheia quando atrasou ou encerrou)
  const usado =
    r.restante_minutos == null
      ? 1
      : Math.min(1, Math.max(0, (r.minutos - r.restante_minutos) / r.minutos));
  const venceu = (r.restante_minutos ?? 0) < 0;
  return (
    <div className="py-1">
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium ring-1 ring-inset",
          classe,
        )}
      >
        <Icone size={15} />
        {textoSla(r)}
      </span>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-superficie-2"
        aria-hidden
      >
        <motion.div
          className={cn("h-full rounded-full", barra)}
          initial={{ width: 0 }}
          animate={{
            width: `${usado * 100}%`,
            transition: { duration: DURACAO.entrada, ease: EASE_SAIDA },
          }}
        />
      </div>
      <dl className="mt-2.5 space-y-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-suave">Prazo</dt>
          <dd>{duracao(r.minutos)} úteis</dd>
        </div>
        {r.cumprido_em ? (
          <div className="flex justify-between gap-3">
            <dt className="text-suave">Resolvido</dt>
            <dd>{formatarDataHora(r.cumprido_em)}</dd>
          </div>
        ) : r.prazo ? (
          <div className="flex justify-between gap-3">
            <dt className="text-suave">{venceu ? "Venceu" : "Vence"}</dt>
            <dd
              className={cn(
                venceu && "font-medium text-red-600 dark:text-red-400",
              )}
            >
              {formatarDataHora(r.prazo)}
            </dd>
          </div>
        ) : null}
      </dl>
      {r.pausado && (
        <p className="mt-2 text-xs text-suave">
          O prazo está parado: o status atual pausa o SLA.
        </p>
      )}
    </div>
  );
}
