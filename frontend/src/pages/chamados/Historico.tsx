import { useGSAP } from "@gsap/react";
import { IconArrowRight, IconArrowsExchange, IconCheck, IconClock, IconLock, IconReceipt } from "@tabler/icons-react";
import gsap from "gsap";
import { AnimatePresence, motion } from "motion/react";
import { useRef } from "react";

import { useCausas } from "@/api/opcoes";
import type { Anexo, Cadastro, ChamadoDetalhe, Interacao } from "@/api/tipos";
import { Avatar } from "@/layout/MenuUsuario";
import { ChipAnexo } from "@/pages/chamados/Arquivos";
import { SeloStatus } from "@/pages/chamados/visual";
import { cn } from "@/ui/cn";
import { formatarDataHora, formatarMinutos, tempoRelativo } from "@/ui/formato";
import { EASE_SAIDA, prefereMenosMovimento } from "@/ui/movimento";

gsap.registerPlugin(useGSAP);

function Etiqueta({ icone, children }: { icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-superficie-2 px-2 py-1 text-xs text-suave">
      {icone}
      {children}
    </span>
  );
}

function ItemHistorico({ i, causas, anexos, solicitanteId }: {
  i: Interacao;
  causas: Cadastro[];
  anexos: Anexo[];
  solicitanteId: number;
}) {
  const doSolicitante = i.autor.id === solicitanteId;
  const temTransferencia = i.transferido_grupo || i.transferido_operador;
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: -12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.45, ease: EASE_SAIDA } }}
      className="relative flex gap-3 pb-6 last:pb-0"
      data-anim="item"
    >
      <Avatar nome={i.autor.nome} className={cn("relative z-[1] mt-0.5", doSolicitante && "from-sky-400 to-cyan-500")} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
          <span className="font-medium">{i.autor.nome}</span>
          {doSolicitante && <span className="text-[11px] text-sky-600 dark:text-sky-400">solicitante</span>}
          {!i.publica && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-1.5 py-px text-[11px] font-medium text-amber-700 dark:text-amber-300">
              <IconLock size={11} /> nota interna
            </span>
          )}
          <time dateTime={i.criado_em} title={formatarDataHora(i.criado_em)} className="text-xs text-suave">
            {tempoRelativo(i.criado_em)}
          </time>
        </div>

        {i.texto && (
          <div
            className={cn(
              "mt-2 rounded-2xl rounded-tl-md border px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words",
              i.publica ? "border-borda bg-superficie" : "border-dashed border-amber-500/40 bg-amber-500/[0.05]",
            )}
          >
            {i.texto}
          </div>
        )}

        {(i.status || temTransferencia || i.minutos_gastos || i.protocolo_terceiro || anexos.length > 0) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {i.status && (
              <span className="inline-flex items-center gap-1.5 text-xs">
                {i.status_anterior && <SeloStatus status={i.status_anterior} className="opacity-60" />}
                <IconArrowRight size={13} className="text-suave" />
                <SeloStatus status={i.status} />
              </span>
            )}
            {i.causa_id && (
              <Etiqueta icone={<IconCheck size={13} />}>
                Causa: {causas.find((c) => c.id === i.causa_id)?.nome ?? `#${i.causa_id}`}
              </Etiqueta>
            )}
            {temTransferencia && (
              <Etiqueta icone={<IconArrowsExchange size={13} />}>
                Transferido para {[i.transferido_grupo?.nome, i.transferido_operador?.nome].filter(Boolean).join(" · ")}
              </Etiqueta>
            )}
            {i.minutos_gastos != null && i.minutos_gastos > 0 && (
              <Etiqueta icone={<IconClock size={13} />}>{formatarMinutos(i.minutos_gastos)}</Etiqueta>
            )}
            {i.protocolo_terceiro && <Etiqueta icone={<IconReceipt size={13} />}>Protocolo {i.protocolo_terceiro}</Etiqueta>}
            {anexos.map((a) => (
              <ChipAnexo key={a.id} anexo={a} />
            ))}
          </div>
        )}
      </div>
    </motion.li>
  );
}

/**
 * Histórico do chamado, do mais novo para o mais antigo, terminando na abertura.
 * A linha do tempo "se desenha" ao abrir (GSAP); interações novas entram por cima.
 */
export function Historico({ chamado }: { chamado: ChamadoDetalhe }) {
  const raiz = useRef<HTMLDivElement>(null);
  const causas = useCausas().data ?? [];
  const interacoes = [...chamado.interacoes].sort((a, b) => b.criado_em.localeCompare(a.criado_em) || b.id - a.id);
  const anexosPor = new Map<number | null, Anexo[]>();
  for (const a of chamado.anexos) anexosPor.set(a.interacao_id, [...(anexosPor.get(a.interacao_id) ?? []), a]);
  const anexosAbertura = anexosPor.get(null) ?? [];

  useGSAP(
    () => {
      if (prefereMenosMovimento()) return;
      gsap.from("[data-anim='linha']", { scaleY: 0, transformOrigin: "top center", duration: 1.1, ease: "power3.inOut" });
    },
    { scope: raiz },
  );

  return (
    <div ref={raiz} className="relative">
      {/* linha que liga os avatares */}
      <span data-anim="linha" aria-hidden className="absolute top-2 bottom-2 left-4 w-px bg-gradient-to-b from-borda-forte via-borda to-transparent" />
      <ol className="relative">
        <AnimatePresence initial={false}>
          {interacoes.map((i) => (
            <ItemHistorico key={i.id} i={i} causas={causas} anexos={anexosPor.get(i.id) ?? []} solicitanteId={chamado.solicitante.id} />
          ))}
        </AnimatePresence>

        {/* abertura do chamado: a descrição original */}
        <li className="relative flex gap-3">
          <Avatar nome={chamado.aberto_por.nome} className="relative z-[1] mt-0.5 from-sky-400 to-cyan-500" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className="font-medium">{chamado.aberto_por.nome}</span>
              <span className="text-xs text-suave">
                abriu o chamado via {chamado.canal.nome} ·{" "}
                <time dateTime={chamado.criado_em} title={formatarDataHora(chamado.criado_em)}>
                  {tempoRelativo(chamado.criado_em)}
                </time>
              </span>
            </div>
            <div className="mt-2 rounded-2xl rounded-tl-md border border-borda bg-superficie-2/60 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words">
              {chamado.descricao}
            </div>
            {anexosAbertura.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {anexosAbertura.map((a) => (
                  <ChipAnexo key={a.id} anexo={a} />
                ))}
              </div>
            )}
          </div>
        </li>
      </ol>
    </div>
  );
}
