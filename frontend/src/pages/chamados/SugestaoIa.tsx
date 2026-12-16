import {
  IconChevronRight,
  IconCopy,
  IconDatabaseSearch,
  IconHistory,
  IconRefresh,
  IconSparkles,
  IconThumbDown,
  IconThumbUp,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";

import { api } from "@/api/client";
import type { ChamadoDetalhe } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Cartao } from "@/components/Pagina";
import { Codigo } from "@/pages/chamados/visual";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { Selo } from "@/ui/Controles";
import { tempoRelativo } from "@/ui/formato";
import { EASE_SAIDA } from "@/ui/movimento";

type Nivel = "baixa" | "media" | "alta";

interface Sugestao {
  id: number;
  criado_em: string;
  modelo: string;
  resumo: string;
  causas: { causa: string; evidencia: string; probabilidade: Nivel }[];
  ja_ocorreu: {
    ocorreu: boolean;
    comentario: string;
    links: { id: number; codigo: string }[];
  };
  passos: string[];
  resposta_sugerida: string;
  confianca: Nivel;
  consultas_feitas: {
    banco: string;
    objetivo: string;
    sql: string;
    linhas: number | null;
    erro: string | null;
  }[];
  consultas: number;
  custo_usd: string;
  util: boolean | null;
}

interface SituacaoIa {
  disponivel: boolean;
  motivo: string | null;
  sugestao: Sugestao | null;
}

const PROBABILIDADE = {
  alta: { rotulo: "Muito provável", cor: "verde" },
  media: { rotulo: "Provável", cor: "marca" },
  baixa: { rotulo: "Pouco provável", cor: "cinza" },
} as const;

function Titulo({ children }: { children: string }) {
  return (
    <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-suave uppercase">
      {children}
    </h3>
  );
}

const CONFIANCA = {
  alta: { rotulo: "Confiança alta", cor: "verde" },
  media: { rotulo: "Confiança média", cor: "marca" },
  baixa: { rotulo: "Confiança baixa", cor: "amarelo" },
} as const;

/** Cartão da IA na tela do chamado: só para operadores e só nas áreas liberadas. */
export function SugestaoIa({ chamado }: { chamado: ChamadoDetalhe }) {
  const { ehOperador } = useUsuario();
  const avisar = useAvisos();
  const cliente = useQueryClient();
  const chave = ["sugestao-ia", chamado.id];

  const consulta = useQuery({
    queryKey: chave,
    queryFn: () => api<SituacaoIa>(`/chamados/${chamado.id}/sugestao-ia`),
    enabled: ehOperador,
    staleTime: Infinity,
  });

  const gerar = useMutation({
    mutationFn: () =>
      api<Sugestao>(`/chamados/${chamado.id}/sugestao-ia`, { metodo: "POST" }),
    onSuccess: (sugestao) =>
      cliente.setQueryData<SituacaoIa>(chave, (s) => s && { ...s, sugestao }),
    onError: (e) => avisar({ tipo: "erro", mensagem: e.message }),
  });

  const avaliar = useMutation({
    mutationFn: ({ id, util }: { id: number; util: boolean }) =>
      api<Sugestao>(`/sugestoes-ia/${id}/avaliacao`, {
        metodo: "POST",
        corpo: { util },
      }),
    onSuccess: (sugestao) => {
      cliente.setQueryData<SituacaoIa>(chave, (s) => s && { ...s, sugestao });
      avisar({
        tipo: "sucesso",
        mensagem: "Obrigado! Isso ajuda a medir a IA.",
      });
    },
  });

  const situacao = consulta.data;
  if (!ehOperador || !situacao) return null;
  const sugestao = situacao.sugestao;
  if (!situacao.disponivel && !sugestao) return null;

  return (
    <Cartao className="overflow-hidden border-marca-500/25">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-marca-500/[0.06] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-marca-500/15 text-marca-600 dark:text-marca-300">
            <IconSparkles size={16} />
          </span>
          <div>
            <h2 className="text-sm font-semibold">Sugestão da IA</h2>
            <p className="text-xs text-suave">
              {sugestao
                ? `${tempoRelativo(sugestao.criado_em)} · ${sugestao.consultas} consulta(s)`
                : "Investiga nos bancos de dados a causa do problema."}
            </p>
          </div>
        </div>
        {situacao.disponivel && (
          <Botao
            tamanho="sm"
            variante={sugestao ? "fantasma" : "primario"}
            icone={
              sugestao ? <IconRefresh size={14} /> : <IconSparkles size={14} />
            }
            carregando={gerar.isPending}
            onClick={() => gerar.mutate()}
          >
            {gerar.isPending
              ? "Analisando…"
              : sugestao
                ? "Gerar de novo"
                : "Sugerir solução"}
          </Botao>
        )}
      </div>

      <AnimatePresence initial={false}>
        {gerar.isPending && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="border-t border-borda px-4 py-3 text-xs text-suave"
            role="status"
          >
            Investigando nos bancos de dados… costuma levar de 10 a 60 segundos.
          </motion.p>
        )}
      </AnimatePresence>

      {sugestao && (
        <motion.div
          key={sugestao.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: { duration: 0.35, ease: EASE_SAIDA },
          }}
          className={cn(
            "flex flex-col gap-4 border-t border-borda px-4 py-4 text-sm",
            gerar.isPending && "opacity-50",
          )}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="font-medium">{sugestao.resumo}</p>
            <Selo cor={CONFIANCA[sugestao.confianca].cor} ponto>
              {CONFIANCA[sugestao.confianca].rotulo}
            </Selo>
          </div>

          <section>
            <Titulo>Causas possíveis (encontradas no banco)</Titulo>
            {sugestao.causas.length === 0 ? (
              <p className="text-suave">
                O banco não mostrou uma causa. Siga pelo atendimento normal.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {sugestao.causas.map((c, i) => (
                  <li
                    key={i}
                    className="rounded-xl border border-borda px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="font-medium">{c.causa}</p>
                      <Selo cor={PROBABILIDADE[c.probabilidade].cor}>
                        {PROBABILIDADE[c.probabilidade].rotulo}
                      </Selo>
                    </div>
                    <p className="mt-1 flex gap-1.5 text-xs leading-relaxed text-suave">
                      <IconDatabaseSearch
                        size={14}
                        className="mt-px shrink-0"
                        aria-label="Evidência no banco"
                      />
                      {c.evidencia}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            className={cn(
              "flex flex-wrap items-center gap-2 rounded-xl px-3 py-2.5",
              sugestao.ja_ocorreu.ocorreu
                ? "bg-amber-500/10"
                : "bg-superficie-2",
            )}
          >
            <IconHistory size={15} className="shrink-0 text-suave" />
            <span className="font-medium">
              {sugestao.ja_ocorreu.ocorreu
                ? "Já aconteceu antes"
                : "Não achamos esse erro em chamados anteriores"}
            </span>
            {sugestao.ja_ocorreu.links.map((b) => (
              <Link
                key={b.id}
                to={`/chamados/${b.id}`}
                className="rounded-md border border-borda bg-superficie px-1.5 py-0.5 transition-colors hover:border-marca-500/50"
              >
                <Codigo codigo={b.codigo} />
              </Link>
            ))}
            {sugestao.ja_ocorreu.comentario && (
              <span className="w-full text-xs text-suave">
                {sugestao.ja_ocorreu.comentario}
              </span>
            )}
          </section>

          {sugestao.passos.length > 0 && (
            <section>
              <Titulo>Passos sugeridos</Titulo>
              <ol className="list-decimal space-y-1 pl-5 leading-relaxed marker:text-suave">
                {sugestao.passos.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ol>
            </section>
          )}

          <section>
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold tracking-wide text-suave uppercase">
                Resposta sugerida ao solicitante
              </h3>
              <Botao
                tamanho="sm"
                variante="fantasma"
                icone={<IconCopy size={13} />}
                onClick={() => {
                  navigator.clipboard?.writeText(sugestao.resposta_sugerida);
                  avisar({
                    tipo: "info",
                    mensagem: "Resposta copiada. Revise antes de enviar.",
                  });
                }}
              >
                Copiar
              </Botao>
            </div>
            <p className="rounded-xl bg-superficie-2 px-3 py-2.5 leading-relaxed whitespace-pre-line">
              {sugestao.resposta_sugerida}
            </p>
          </section>

          {sugestao.consultas_feitas.length > 0 && (
            <details className="group rounded-xl border border-borda">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs text-suave select-none hover:text-texto">
                <IconChevronRight
                  size={14}
                  className="transition-transform group-open:rotate-90"
                />
                Consultas que a IA fez no banco (
                {sugestao.consultas_feitas.length})
              </summary>
              <ol className="flex flex-col gap-2 border-t border-borda px-3 py-2.5">
                {sugestao.consultas_feitas.map((c, i) => (
                  <li key={i} className="text-xs">
                    <p className="text-suave">
                      <span className="font-medium text-texto">
                        {c.objetivo}
                      </span>{" "}
                      · {c.banco} ·{" "}
                      {c.erro ? (
                        <span className="text-rose-500">
                          recusada: {c.erro}
                        </span>
                      ) : (
                        `${c.linhas} linha(s)`
                      )}
                    </p>
                    <pre className="mt-1 overflow-x-auto rounded-lg bg-superficie-2 px-2.5 py-2 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap">
                      {c.sql}
                    </pre>
                  </li>
                ))}
              </ol>
            </details>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borda pt-3">
            <div className="flex items-center gap-1">
              <span className="mr-1 text-xs text-suave">Ajudou?</span>
              {[
                { util: true, icone: IconThumbUp, rotulo: "Sim, ajudou" },
                { util: false, icone: IconThumbDown, rotulo: "Não ajudou" },
              ].map(({ util, icone: Icone, rotulo }) => (
                <button
                  key={rotulo}
                  type="button"
                  title={rotulo}
                  aria-label={rotulo}
                  aria-pressed={sugestao.util === util}
                  disabled={avaliar.isPending}
                  onClick={() => avaliar.mutate({ id: sugestao.id, util })}
                  className={cn(
                    "grid size-8 place-items-center rounded-lg text-suave transition-colors hover:bg-superficie-2 hover:text-texto",
                    sugestao.util === util &&
                      (util
                        ? "bg-emerald-500/12 text-emerald-600"
                        : "bg-rose-500/10 text-rose-500"),
                  )}
                >
                  <Icone size={16} />
                </button>
              ))}
            </div>
            <span className="text-[11px] text-suave">
              É uma sugestão: confira antes de aplicar. · custo ≈ US${" "}
              {Number(sugestao.custo_usd).toFixed(3)}
            </span>
          </div>
        </motion.div>
      )}
    </Cartao>
  );
}
