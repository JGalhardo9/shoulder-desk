/**
 * Agenda dos operadores: os atendimentos marcados na semana (visitas, horários
 * combinados com a loja). Clicar abre o chamado. Marcar/remarcar é na tela do chamado.
 */
import {
  IconCalendarEvent,
  IconChevronLeft,
  IconChevronRight,
  IconMapPin,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { api } from "@/api/client";
import type { AgendaItem } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { SeloStatus } from "@/pages/chamados/visual";
import { Botao } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { Segmentado } from "@/ui/Controles";
import { EASE_SAIDA } from "@/ui/movimento";

type Escopo = "meus" | "equipe" | "todos";

const ALTURA_HORA = 56; // px
const DIA_MS = 86_400_000;

const fmtDiaSemana = new Intl.DateTimeFormat("pt-BR", { weekday: "short" });
const fmtHora = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" });
const fmtMes = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
});
const fmtDiaLongo = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

function inicioDaSemana(d: Date) {
  const s = new Date(d);
  s.setHours(0, 0, 0, 0);
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); // segunda
  return s;
}

const mesmoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

function paraParam(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function rotuloSemana(seg: Date) {
  const dom = new Date(seg.getTime() + 6 * DIA_MS);
  const mesSeg = fmtMes.format(seg);
  const mesDom = fmtMes.format(dom);
  if (mesSeg === mesDom)
    return `${seg.getDate()} – ${dom.getDate()} de ${mesSeg}`;
  return `${seg.getDate()} de ${fmtMes.format(seg).split(" ")[0]} – ${dom.getDate()} de ${mesDom}`;
}

interface Evento {
  item: AgendaItem;
  inicio: Date;
  fim: Date;
  semFim: boolean;
  coluna: number;
  colunas: number;
}

/** Eventos de um dia lado a lado quando os horários se cruzam. */
function distribuir(itens: AgendaItem[]): Evento[] {
  const eventos = itens
    .map((item) => {
      const inicio = new Date(item.agendamento_inicio);
      const fim = item.agendamento_fim
        ? new Date(item.agendamento_fim)
        : new Date(inicio.getTime() + 3600_000);
      return {
        item,
        inicio,
        fim,
        semFim: !item.agendamento_fim,
        coluna: 0,
        colunas: 1,
      };
    })
    .sort((a, b) => a.inicio.getTime() - b.inicio.getTime());

  let grupo: Evento[] = [];
  let fimGrupo = 0;
  const fechar = () => {
    const n = Math.max(1, ...grupo.map((e) => e.coluna + 1));
    grupo.forEach((e) => (e.colunas = n));
    grupo = [];
  };
  for (const e of eventos) {
    if (grupo.length && e.inicio.getTime() >= fimGrupo) fechar();
    const ocupadas = new Set(
      grupo.filter((g) => g.fim > e.inicio).map((g) => g.coluna),
    );
    let c = 0;
    while (ocupadas.has(c)) c++;
    e.coluna = c;
    grupo.push(e);
    fimGrupo = Math.max(fimGrupo, e.fim.getTime());
  }
  fechar();
  return eventos;
}

export function Agenda() {
  const { usuario } = useUsuario();
  const [params, setParams] = useSearchParams();
  const semana = useMemo(() => {
    const p = params.get("semana");
    return inicioDaSemana(p ? new Date(`${p}T12:00:00`) : new Date());
  }, [params]);
  const escopo =
    (params.get("escopo") as Escopo | null) ??
    (usuario?.perfil === "A" ? "todos" : "equipe");
  const dias = Array.from(
    { length: 7 },
    (_, i) => new Date(semana.getTime() + i * DIA_MS),
  );
  const fimSemana = new Date(semana.getTime() + 7 * DIA_MS);

  const consulta = useQuery({
    queryKey: ["agenda", paraParam(semana), escopo],
    queryFn: () =>
      api<AgendaItem[]>(
        `/agenda?${new URLSearchParams({ de: semana.toISOString(), ate: fimSemana.toISOString(), escopo })}`,
      ),
    refetchInterval: 60_000,
  });

  function definir(c: { semana?: Date | null; escopo?: Escopo }) {
    const novo = new URLSearchParams(params);
    if (c.semana !== undefined) {
      if (c.semana === null || mesmoDia(inicioDaSemana(new Date()), c.semana))
        novo.delete("semana");
      else novo.set("semana", paraParam(c.semana));
    }
    if (c.escopo) novo.set("escopo", c.escopo);
    setParams(novo, { replace: true });
  }

  const itens = consulta.data ?? [];

  return (
    <Pagina
      titulo="Agenda"
      descricao="Visitas e horários combinados com as lojas. Para marcar, abra o chamado e use “Agendar”."
      acoes={
        <Segmentado
          rotulo="De quem"
          valor={escopo}
          aoMudar={(v) => definir({ escopo: v })}
          opcoes={[
            { valor: "meus", rotulo: "Meus" },
            { valor: "equipe", rotulo: "Minha equipe" },
            { valor: "todos", rotulo: "Todos" },
          ]}
        />
      }
    >
      <Bloco>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Semana anterior"
              onClick={() =>
                definir({ semana: new Date(semana.getTime() - 7 * DIA_MS) })
              }
              className="grid size-8 place-items-center rounded-lg text-suave hover:bg-superficie-2 hover:text-texto"
            >
              <IconChevronLeft size={18} />
            </button>
            <button
              type="button"
              aria-label="Próxima semana"
              onClick={() =>
                definir({ semana: new Date(semana.getTime() + 7 * DIA_MS) })
              }
              className="grid size-8 place-items-center rounded-lg text-suave hover:bg-superficie-2 hover:text-texto"
            >
              <IconChevronRight size={18} />
            </button>
          </div>
          <h2 className="text-base font-semibold first-letter:uppercase">
            {rotuloSemana(semana)}
          </h2>
          <Botao
            tamanho="sm"
            variante="secundario"
            className="ml-1"
            onClick={() => definir({ semana: null })}
          >
            Hoje
          </Botao>
          <span className="ml-auto text-xs text-suave">
            {consulta.isPending
              ? "Carregando…"
              : itens.length === 0
                ? "Nada agendado nesta semana"
                : `${itens.length} ${itens.length === 1 ? "atendimento" : "atendimentos"}`}
          </span>
        </div>

        {consulta.error ? (
          <ErroCarregar erro={consulta.error} />
        ) : (
          <>
            <GradeSemana
              dias={dias}
              itens={itens}
              chave={paraParam(semana) + escopo}
            />
            <ListaDias dias={dias} itens={itens} />
          </>
        )}
      </Bloco>
    </Pagina>
  );
}

/* ---------- grade (telas médias e grandes) ---------- */

function GradeSemana({
  dias,
  itens,
  chave,
}: {
  dias: Date[];
  itens: AgendaItem[];
  chave: string;
}) {
  const agora = useAgora();
  const porDia = dias.map((d) =>
    distribuir(
      itens.filter((i) => mesmoDia(new Date(i.agendamento_inicio), d)),
    ),
  );

  // janela de horas: 7h–20h, aumentando se houver algo fora
  const horas = porDia
    .flat()
    .flatMap((e) => [
      e.inicio.getHours(),
      e.fim.getHours() + (e.fim.getMinutes() ? 1 : 0),
    ]);
  const de = Math.min(7, ...horas);
  const ate = Math.max(20, ...horas);
  const linhas = Array.from({ length: ate - de }, (_, i) => de + i);

  return (
    <Cartao className="hidden overflow-hidden md:block">
      {/* cabeçalho dos dias */}
      <div className="grid grid-cols-[3.5rem_repeat(7,1fr)] overflow-y-hidden border-b border-borda [scrollbar-gutter:stable]">
        <span />
        {dias.map((d) => {
          const hoje = mesmoDia(d, agora);
          return (
            <div
              key={d.toISOString()}
              className="border-l border-borda px-2 py-2.5 text-center"
            >
              <p
                className={cn(
                  "text-[11px] font-medium uppercase",
                  hoje ? "text-marca-500" : "text-suave",
                )}
              >
                {fmtDiaSemana.format(d).replace(".", "")}
              </p>
              <p
                className={cn(
                  "mx-auto mt-0.5 grid size-8 place-items-center rounded-full text-sm font-semibold",
                  hoje && "bg-marca-500 text-white",
                )}
              >
                {d.getDate()}
              </p>
            </div>
          );
        })}
      </div>

      {/* horas */}
      <div
        data-lenis-prevent
        className="max-h-[34rem] overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
      >
        <div
          className="relative grid grid-cols-[3.5rem_repeat(7,1fr)]"
          style={{ height: linhas.length * ALTURA_HORA }}
        >
          <div className="relative">
            {linhas.map((h, i) => (
              <span
                key={h}
                className="absolute right-2 -translate-y-1/2 text-[10px] text-suave tabular-nums"
                style={{ top: i * ALTURA_HORA }}
              >
                {i === 0 ? "" : `${String(h).padStart(2, "0")}:00`}
              </span>
            ))}
          </div>
          {dias.map((d, idx) => {
            const hoje = mesmoDia(d, agora);
            const fimDeSemana = d.getDay() === 0 || d.getDay() === 6;
            return (
              <div
                key={d.toISOString()}
                className={cn(
                  "relative border-l border-borda",
                  fimDeSemana && "bg-superficie-2/40",
                  hoje && "bg-marca-500/[0.04]",
                )}
              >
                {linhas.map((h, i) => (
                  <div
                    key={h}
                    className="absolute inset-x-0 border-t border-borda/60"
                    style={{ top: i * ALTURA_HORA }}
                  />
                ))}
                {hoje && agora.getHours() >= de && agora.getHours() < ate && (
                  <div
                    className="absolute inset-x-0 z-10 flex items-center"
                    style={{
                      top:
                        (agora.getHours() - de + agora.getMinutes() / 60) *
                        ALTURA_HORA,
                    }}
                  >
                    <span className="-ml-1 size-2 rounded-full bg-rose-500" />
                    <span className="h-px flex-1 bg-rose-500" />
                  </div>
                )}
                <AnimatePresence>
                  {porDia[idx].map((e, n) => (
                    <BlocoEvento
                      key={`${chave}-${e.item.id}`}
                      evento={e}
                      de={de}
                      ordem={n}
                      agora={agora}
                    />
                  ))}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </Cartao>
  );
}

function BlocoEvento({
  evento: e,
  de,
  ordem,
  agora,
}: {
  evento: Evento;
  de: number;
  ordem: number;
  agora: Date;
}) {
  const top =
    (e.inicio.getHours() - de + e.inicio.getMinutes() / 60) * ALTURA_HORA;
  const altura = Math.max(
    ((e.fim.getTime() - e.inicio.getTime()) / 3600_000) * ALTURA_HORA,
    30,
  );
  const passou = e.fim < agora;
  const encerrado =
    e.item.status.situacao === "F" || e.item.status.situacao === "C";
  const cor = e.item.prioridade.cor ?? "#6d5dfc";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92, y: 6 }}
      animate={{
        opacity: 1,
        scale: 1,
        y: 0,
        transition: { duration: 0.35, delay: ordem * 0.04, ease: EASE_SAIDA },
      }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      className="absolute z-[5] p-0.5"
      style={{
        top,
        height: altura,
        left: `${(e.coluna / e.colunas) * 100}%`,
        width: `${100 / e.colunas}%`,
      }}
    >
      <Link
        to={`/chamados/${e.item.id}`}
        title={`${e.item.assunto} · ${fmtHora.format(e.inicio)}${e.semFim ? "" : ` – ${fmtHora.format(e.fim)}`}`}
        className={cn(
          "group flex h-full flex-col overflow-hidden rounded-lg border-l-[3px] bg-superficie px-2 py-1 text-left shadow-sm ring-1 ring-borda transition hover:z-20 hover:-translate-y-px hover:shadow-md",
          (passou || encerrado) && "opacity-55",
        )}
        style={{
          borderLeftColor: cor,
          backgroundImage: `linear-gradient(${cor}14, ${cor}14)`,
        }}
      >
        <span className="text-[10px] font-medium text-suave tabular-nums">
          {fmtHora.format(e.inicio)}
          {!e.semFim && ` – ${fmtHora.format(e.fim)}`}
        </span>
        <span
          className={cn(
            "truncate text-xs font-medium leading-snug",
            encerrado && "line-through",
          )}
        >
          {e.item.assunto}
        </span>
        {altura >= 52 && e.item.unidade && (
          <span className="truncate text-[10px] text-suave">
            {e.item.unidade.codigo} · {e.item.unidade.nome}
          </span>
        )}
      </Link>
    </motion.div>
  );
}

/* ---------- lista (celular) ---------- */

function ListaDias({ dias, itens }: { dias: Date[]; itens: AgendaItem[] }) {
  const comItens = dias
    .map((d) => ({
      d,
      lista: itens.filter((i) => mesmoDia(new Date(i.agendamento_inicio), d)),
    }))
    .filter((x) => x.lista.length);

  return (
    <div className="flex flex-col gap-4 md:hidden">
      {comItens.length === 0 && (
        <Cartao className="flex flex-col items-center gap-2 px-6 py-10 text-center text-sm text-suave">
          <IconCalendarEvent size={22} className="opacity-60" />
          Nada agendado nesta semana.
        </Cartao>
      )}
      {comItens.map(({ d, lista }) => (
        <section key={d.toISOString()}>
          <h3 className="mb-2 text-xs font-semibold text-suave uppercase first-letter:uppercase">
            {fmtDiaLongo.format(d)}
          </h3>
          <Cartao className="divide-y divide-borda">
            {lista.map((i) => (
              <Link
                key={i.id}
                to={`/chamados/${i.id}`}
                className="flex items-start gap-3 px-4 py-3 hover:bg-superficie-2"
              >
                <span className="w-12 shrink-0 pt-0.5 text-sm font-semibold tabular-nums">
                  {fmtHora.format(new Date(i.agendamento_inicio))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {i.assunto}
                  </span>
                  {i.unidade && (
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-suave">
                      <IconMapPin size={12} />
                      {i.unidade.codigo} · {i.unidade.nome}
                    </span>
                  )}
                </span>
                <SeloStatus status={i.status} />
              </Link>
            ))}
          </Cartao>
        </section>
      ))}
    </div>
  );
}

/** Relógio da tela (a linha vermelha de "agora" anda sozinha). */
function useAgora() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return agora;
}
