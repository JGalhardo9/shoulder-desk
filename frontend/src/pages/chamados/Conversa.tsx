import { IconArrowsExchange, IconCircleCheck, IconClock, IconLock, IconReceipt, IconRefresh } from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

import { useCausas } from "@/api/opcoes";
import type { Anexo, Cadastro, ChamadoDetalhe, Interacao } from "@/api/tipos";
import { Avatar } from "@/layout/MenuUsuario";
import { ListaAnexos } from "@/pages/chamados/Arquivos";
import { SeloStatus } from "@/pages/chamados/visual";
import { cn } from "@/ui/cn";
import { formatarDataHora, formatarMinutos, tempoRelativo } from "@/ui/formato";
import { EASE_SAIDA } from "@/ui/movimento";

function Quando({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={formatarDataHora(iso)} className="text-xs text-suave">
      {tempoRelativo(iso)}
    </time>
  );
}

/** O que a interação mudou (status, transferência…), em frases curtas. */
function eventos(i: Interacao, causas: Cadastro[]): { icone: ReactNode; texto: ReactNode }[] {
  const lista: { icone: ReactNode; texto: ReactNode }[] = [];
  if (i.status) {
    const causa = i.causa_id ? causas.find((c) => c.id === i.causa_id)?.nome ?? `#${i.causa_id}` : null;
    lista.push({
      icone: i.status.situacao === "F" ? <IconCircleCheck size={14} /> : <IconRefresh size={14} />,
      texto: (
        <>
          mudou o status para <SeloStatus status={i.status} className="mx-0.5 align-middle" />
          {causa && <> · causa <strong className="font-medium text-texto">{causa}</strong></>}
        </>
      ),
    });
  }
  if (i.transferido_grupo || i.transferido_operador) {
    lista.push({
      icone: <IconArrowsExchange size={14} />,
      texto: (
        <>
          transferiu para{" "}
          <strong className="font-medium text-texto">
            {[i.transferido_grupo?.nome, i.transferido_operador?.nome].filter(Boolean).join(" · ")}
          </strong>
        </>
      ),
    });
  }
  if (i.minutos_gastos) lista.push({ icone: <IconClock size={14} />, texto: <>registrou {formatarMinutos(i.minutos_gastos)} de trabalho</> });
  if (i.protocolo_terceiro) lista.push({ icone: <IconReceipt size={14} />, texto: <>protocolo do terceiro: {i.protocolo_terceiro}</> });
  return lista;
}

/** Linha pequena de registro (não é mensagem): "Fulano mudou o status para X". */
function LinhaEvento({ icone, autor, texto, quando }: { icone: ReactNode; autor?: string; texto: ReactNode; quando?: string }) {
  return (
    <div className="flex items-center gap-2.5 text-[13px] text-suave">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-superficie-2 ring-1 ring-borda">{icone}</span>
      <p className="min-w-0 leading-relaxed">
        {autor && <span className="font-medium text-texto">{autor} </span>}
        {texto}
        {quando && <> · <Quando iso={quando} /></>}
      </p>
    </div>
  );
}

function Mensagem({ i, anexos, doSolicitante, causas }: { i: Interacao; anexos: Anexo[]; doSolicitante: boolean; causas: Cadastro[] }) {
  const mudancas = eventos(i, causas);

  // só registro (sem texto): vira linha pequena
  if (!i.texto) {
    return (
      <div className="flex flex-col gap-2 pl-1.5">
        {mudancas.map((e, n) => (
          <LinhaEvento key={n} icone={e.icone} autor={i.autor.nome} texto={e.texto} quando={n === 0 ? i.criado_em : undefined} />
        ))}
        <ListaAnexos anexos={anexos} className="pl-8" />
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <Avatar nome={i.autor.nome} className={cn("mt-0.5", doSolicitante && "from-sky-400 to-cyan-500")} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-medium">{i.autor.nome}</span>
          {doSolicitante && <span className="text-xs text-sky-600 dark:text-sky-400">solicitante</span>}
          <Quando iso={i.criado_em} />
        </div>
        <div
          className={cn(
            "mt-1.5 rounded-2xl rounded-tl-md px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words",
            !i.publica
              ? "border border-dashed border-amber-500/40 bg-amber-500/[0.06]"
              : doSolicitante
                ? "bg-sky-500/[0.08] ring-1 ring-sky-500/15"
                : "bg-superficie ring-1 ring-borda",
          )}
        >
          {!i.publica && (
            <span className="mb-1.5 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
              <IconLock size={12} /> Comentário interno · só a equipe vê
            </span>
          )}
          {i.texto}
        </div>
        <ListaAnexos anexos={anexos} className="mt-2" />
        {mudancas.length > 0 && (
          <div className="mt-2.5 flex flex-col gap-2">
            {mudancas.map((e, n) => (
              <LinhaEvento key={n} icone={e.icone} texto={e.texto} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Conversa do chamado: a resposta mais nova logo abaixo da caixa de resposta,
 * descendo até o pedido original, no fim. Mudanças de status e transferências
 * aparecem como linhas pequenas, sem competir com as mensagens.
 */
export function Conversa({ chamado }: { chamado: ChamadoDetalhe }) {
  const causas = useCausas().data ?? [];
  const interacoes = [...chamado.interacoes].sort((a, b) => b.criado_em.localeCompare(a.criado_em) || b.id - a.id);
  const anexosPor = new Map<number | null, Anexo[]>();
  for (const a of chamado.anexos) anexosPor.set(a.interacao_id, [...(anexosPor.get(a.interacao_id) ?? []), a]);
  const anexosDoPedido = anexosPor.get(null) ?? [];

  return (
    <div className="flex flex-col gap-6">
      {interacoes.length === 0 ? (
        <p className="text-center text-sm text-suave">Ainda não há respostas.</p>
      ) : (
        <ol className="flex flex-col gap-5">
          <AnimatePresence initial={false}>
            {interacoes.map((i) => (
              <motion.li
                key={i.id}
                layout="position"
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE_SAIDA } }}
              >
                <Mensagem i={i} anexos={anexosPor.get(i.id) ?? []} doSolicitante={i.autor.id === chamado.solicitante.id} causas={causas} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}
      {/* o pedido original fica no fim (é o começo da história) */}
      <section className="rounded-2xl bg-superficie p-5 ring-1 ring-borda">
        <div className="flex items-center gap-3">
          <Avatar nome={chamado.solicitante.nome} className="from-sky-400 to-cyan-500" />
          <div className="min-w-0 leading-tight">
            <p className="text-sm font-medium">{chamado.solicitante.nome}</p>
            <p className="text-xs text-suave">
              abriu o chamado via {chamado.canal.nome} · <Quando iso={chamado.criado_em} />
              {chamado.aberto_por.id !== chamado.solicitante.id && <> · registrado por {chamado.aberto_por.nome}</>}
            </p>
          </div>
        </div>
        <p className="mt-4 text-[15px] leading-relaxed whitespace-pre-wrap break-words">{chamado.descricao}</p>
        {/* respostas do formulário do assunto (campos extras) */}
        {chamado.campos_extras.length > 0 && (
          <dl className="mt-4 grid gap-x-6 gap-y-2.5 rounded-xl bg-superficie-2 p-4 text-sm sm:grid-cols-2">
            {chamado.campos_extras.map((c) => (
              <div key={c.id} className="min-w-0">
                <dt className="text-xs text-suave">{c.nome}</dt>
                <dd className="mt-0.5 break-words whitespace-pre-line">{/^\d{4}-\d{2}-\d{2}$/.test(c.valor) ? c.valor.split("-").reverse().join("/") : c.valor}</dd>
              </div>
            ))}
          </dl>
        )}
        <ListaAnexos anexos={anexosDoPedido} className="mt-4" />
      </section>

    </div>
  );
}
