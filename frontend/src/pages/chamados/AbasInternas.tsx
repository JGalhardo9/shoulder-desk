import {
  IconChecklist,
  IconArrowsExchange,
  IconAlarm,
  IconAt,
  IconClockExclamation,
  IconCalendarEvent,
  IconCloudUpload,
  IconHandGrab,
  IconMessageCircle,
  IconPaperclip,
  IconPlus,
  IconRefresh,
  IconTag,
  IconTagOff,
  IconTransfer,
  type Icon,
} from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState, type FormEvent } from "react";

import { api, enviarArquivo } from "@/api/client";
import { useOperadores } from "@/api/opcoes";
import type { ChamadoDetalhe, LogChamado } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Cartao } from "@/components/Pagina";
import { Avatar } from "@/layout/MenuUsuario";
import {
  ChipAnexo,
  useSoltarArquivos,
  validarArquivos,
} from "@/pages/chamados/Arquivos";
import { useAtualizarChamado } from "@/pages/chamados/comum";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { formatarBytes, formatarDataHora, tempoRelativo } from "@/ui/formato";
import { EASE_SAIDA, MOLA_VIVA } from "@/ui/movimento";
import { AreaTexto } from "@/ui/Selecao";

function Vazio({ icone: Icone, texto }: { icone: Icon; texto: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-suave">
      <Icone size={26} className="opacity-60" />
      {texto}
    </div>
  );
}

const entrada = {
  initial: { opacity: 0, y: -10 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: EASE_SAIDA },
  },
};

/* ---------------- Comentários internos ---------------- */

export function Comentarios({ chamado }: { chamado: ChamadoDetalhe }) {
  const { usuario } = useUsuario();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const operadores = useOperadores();
  const [texto, setTexto] = useState("");
  const [mencoes, setMencoes] = useState<number[]>([]);

  const comentar = useMutation({
    mutationFn: () =>
      api(`/chamados/${chamado.id}/comentarios`, {
        metodo: "POST",
        corpo: { texto: texto.trim(), mencionar_ids: mencoes },
      }),
    onSuccess: async () => {
      setTexto("");
      setMencoes([]);
      await atualizar();
      avisar({ tipo: "sucesso", mensagem: "Comentário registrado." });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível comentar",
        mensagem: e.message,
      }),
  });

  const outros = (operadores.data ?? []).filter((o) => o.id !== usuario?.id);

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (texto.trim()) comentar.mutate();
        }}
        className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie p-4"
      >
        <AreaTexto
          aria-label="Comentário"
          placeholder="Comentário interno para a equipe (o solicitante não vê)…"
          value={texto}
          onChange={(e) => setTexto(e.currentTarget.value)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-xs text-suave">
            <IconAt size={14} /> Mencionar:
          </span>
          {outros.map((o) => {
            const marcado = mencoes.includes(o.id);
            return (
              <motion.button
                key={o.id}
                type="button"
                aria-pressed={marcado}
                whileTap={{ scale: 0.94 }}
                transition={MOLA_VIVA}
                onClick={() =>
                  setMencoes((m) =>
                    marcado ? m.filter((x) => x !== o.id) : [...m, o.id],
                  )
                }
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs ring-1 transition-colors",
                  marcado
                    ? "bg-marca-500/15 text-marca-700 ring-marca-500/40 dark:text-marca-300"
                    : "text-suave ring-borda hover:text-texto",
                )}
              >
                @{o.nome}
              </motion.button>
            );
          })}
          <Botao
            type="submit"
            tamanho="sm"
            className="ml-auto"
            carregando={comentar.isPending}
            disabled={!texto.trim()}
            icone={<IconPlus size={14} />}
          >
            Comentar
          </Botao>
        </div>
      </form>

      {chamado.comentarios.length === 0 ? (
        <Vazio
          icone={IconMessageCircle}
          texto="Nenhum comentário interno ainda."
        />
      ) : (
        <ul className="flex flex-col gap-4">
          <AnimatePresence initial={false}>
            {chamado.comentarios.map((c) => (
              <motion.li
                key={c.id}
                layout="position"
                {...entrada}
                className="flex gap-3"
              >
                <Avatar nome={c.autor.nome} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2 text-sm">
                    <span className="font-medium">{c.autor.nome}</span>
                    <time
                      className="text-xs text-suave"
                      title={formatarDataHora(c.criado_em)}
                    >
                      {tempoRelativo(c.criado_em)}
                    </time>
                  </div>
                  <p className="mt-1.5 rounded-2xl rounded-tl-md bg-superficie-2 px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {c.mencionados.length > 0 && (
                      <span className="mr-1 font-medium text-marca-600 dark:text-marca-300">
                        {c.mencionados.map((m) => `@${m.nome}`).join(" ")}
                      </span>
                    )}
                    {c.texto}
                  </p>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

/* ---------------- Anexos ---------------- */

export function AnexosChamado({ chamado }: { chamado: ChamadoDetalhe }) {
  const { ehOperador } = useUsuario();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const entradaArquivo = useRef<HTMLInputElement>(null);
  const encerrado =
    chamado.status.situacao === "F" || chamado.status.situacao === "C";
  const podeEnviar = ehOperador || !encerrado;

  const enviar = useMutation({
    mutationFn: async (arquivos: File[]) => {
      for (const a of arquivos)
        await enviarArquivo(`/chamados/${chamado.id}/anexos`, a);
      return arquivos.length;
    },
    onSuccess: async (n) => {
      await atualizar();
      avisar({
        tipo: "sucesso",
        mensagem: n === 1 ? "Arquivo anexado." : `${n} arquivos anexados.`,
      });
    },
    onError: (e) => {
      atualizar();
      avisar({
        tipo: "erro",
        titulo: "Não foi possível anexar",
        mensagem: e.message,
      });
    },
  });

  function receber(lista: FileList | null) {
    if (!lista) return;
    const validos = validarArquivos(lista, avisar);
    if (validos.length) enviar.mutate(validos);
  }
  const soltar = useSoltarArquivos(receber);

  return (
    <div className="flex flex-col gap-5">
      {podeEnviar && (
        <motion.button
          type="button"
          {...soltar.props}
          onClick={() => entradaArquivo.current?.click()}
          disabled={enviar.isPending}
          animate={{ scale: soltar.sobre ? 1.01 : 1 }}
          transition={MOLA_VIVA}
          className={cn(
            "flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors",
            soltar.sobre
              ? "border-marca-500 bg-marca-500/10"
              : "border-borda-forte hover:border-marca-500/50 hover:bg-superficie-2/50",
          )}
        >
          <motion.span
            animate={enviar.isPending ? { y: [0, -4, 0] } : { y: 0 }}
            transition={{
              repeat: enviar.isPending ? Infinity : 0,
              duration: 0.8,
            }}
          >
            <IconCloudUpload size={30} className="text-marca-400" />
          </motion.span>
          <span className="text-sm font-medium">
            {enviar.isPending
              ? "Enviando…"
              : "Arraste arquivos aqui ou clique para escolher"}
          </span>
          <span className="text-xs text-suave">Até 20 MB por arquivo</span>
          <input
            ref={entradaArquivo}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              receber(e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />
        </motion.button>
      )}

      {chamado.anexos.length === 0 ? (
        <Vazio icone={IconPaperclip} texto="Nenhum arquivo anexado." />
      ) : (
        <Cartao className="divide-y divide-borda">
          {chamado.anexos.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center gap-3 px-4 py-3"
            >
              <ChipAnexo anexo={a} />
              <span className="ml-auto text-xs text-suave">
                {a.enviado_por.nome} · {formatarDataHora(a.criado_em)} ·{" "}
                {formatarBytes(a.tamanho_bytes)}
              </span>
            </div>
          ))}
        </Cartao>
      )}
    </div>
  );
}

/* ---------------- Log (auditoria) ---------------- */

const ACOES: Record<string, { rotulo: string; icone: Icon }> = {
  CRIADO: { rotulo: "abriu o chamado", icone: IconPlus },
  STATUS: { rotulo: "mudou o status", icone: IconRefresh },
  TRANSFERENCIA: { rotulo: "transferiu", icone: IconTransfer },
  ASSUMIDO: { rotulo: "assumiu o chamado", icone: IconHandGrab },
  CATEGORIZACAO: { rotulo: "alterou a classificação", icone: IconTag },
  ANEXO: { rotulo: "anexou um arquivo", icone: IconPaperclip },
  AGENDAMENTO: { rotulo: "agendou", icone: IconCalendarEvent },
  AGENDAMENTO_CANCELADO: {
    rotulo: "desmarcou o agendamento",
    icone: IconCalendarEvent,
  },
  REABERTO: { rotulo: "reabriu o chamado", icone: IconArrowsExchange },
  APROVACAO_PEDIDA: { rotulo: "pediu aprovação", icone: IconChecklist },
  APROVADO: { rotulo: "aprovou", icone: IconChecklist },
  REPROVADO: { rotulo: "reprovou", icone: IconChecklist },
  APROVACAO_CANCELADA: {
    rotulo: "cancelou o pedido de aprovação",
    icone: IconChecklist,
  },
  TAG_ADICIONADA: { rotulo: "aplicou a tag", icone: IconTag },
  TAG_REMOVIDA: { rotulo: "tirou a tag", icone: IconTagOff },
  TAREFA: { rotulo: "rodou a tarefa agendada", icone: IconAlarm },
  SLA_VIOLADO: { rotulo: "registrou o SLA vencido", icone: IconClockExclamation },
};

function resumoDetalhe(log: LogChamado): string | null {
  if (!log.detalhe || log.acao === "ASSUMIDO") return null;
  try {
    const d = JSON.parse(log.detalhe) as Record<string, unknown>;
    if (log.acao === "STATUS") return `${d.de} → ${d.para}`;
    if (log.acao === "ANEXO") return `${d.arquivo}`;
    if (log.acao === "CRIADO") return `${d.codigo ?? ""} via ${d.canal ?? "—"}`;
    if (log.acao === "TAG_ADICIONADA" || log.acao === "TAG_REMOVIDA")
      return `${d.tag ?? `tag #${d.tag_id}`}`;
    if (log.acao === "TAREFA")
      return `${d.tarefa ?? ""} (${d.tipo === "FECHAR" ? "fechar" : "lembrete"})`;
    // demais: chave: valor, compacto
    return Object.entries(d)
      .map(
        ([k, v]) =>
          `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`,
      )
      .join(" · ");
  } catch {
    return log.detalhe;
  }
}

export function LogDoChamado({ chamado }: { chamado: ChamadoDetalhe }) {
  if (chamado.logs.length === 0)
    return <Vazio icone={IconRefresh} texto="Nada registrado ainda." />;
  return (
    <Cartao className="overflow-hidden">
      <ol className="divide-y divide-borda">
        {chamado.logs.map((l, i) => {
          const acao = ACOES[l.acao] ?? {
            rotulo: l.acao.toLowerCase(),
            icone: IconRefresh,
          };
          const Icone = acao.icone;
          const detalhe = resumoDetalhe(l);
          return (
            <motion.li
              key={l.id}
              initial={{ opacity: 0, x: -6 }}
              animate={{
                opacity: 1,
                x: 0,
                transition: {
                  delay: Math.min(i, 15) * 0.02,
                  duration: 0.3,
                  ease: EASE_SAIDA,
                },
              }}
              className="flex items-start gap-3 px-4 py-3 text-sm"
            >
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-superficie-2 text-suave">
                <Icone size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p>
                  <span className="font-medium">
                    {l.usuario?.nome ?? "Sistema"}
                  </span>{" "}
                  <span className="text-suave">{acao.rotulo}</span>
                </p>
                {detalhe && (
                  <p
                    className="mt-0.5 truncate font-mono text-xs text-suave"
                    title={detalhe}
                  >
                    {detalhe}
                  </p>
                )}
              </div>
              <time
                className="shrink-0 text-xs text-suave"
                title={formatarDataHora(l.criado_em)}
              >
                {tempoRelativo(l.criado_em)}
              </time>
            </motion.li>
          );
        })}
      </ol>
    </Cartao>
  );
}
