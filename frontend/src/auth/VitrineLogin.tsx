/**
 * Painel da marca na tela de login: um "palco" que mostra a vida de um chamado
 * (abre → alguém responde → resolve) em loop, com avisos do sino, conversa e SLA.
 * Os chamados aqui são exemplos fixos, só ilustração (não vêm da API).
 * Quem pede menos movimento no sistema vê tudo parado.
 */
import {
  IconBell,
  IconCheck,
  IconCircleCheck,
  IconClockHour4,
  IconDeviceDesktop,
  IconHeadset,
  IconPrinter,
  IconReceipt,
  IconRoute,
  IconTicket,
  IconUsers,
  type Icon,
} from "@tabler/icons-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

import { cn } from "@/ui/cn";
import { Logo } from "@/ui/Logo";
import { EASE_SAIDA, MOLA, MOLA_VIVA } from "@/ui/movimento";

/* ---------- dados de exemplo ---------- */

interface Exemplo {
  codigo: string;
  assunto: string;
  local: string;
  setor: string;
  Icone: Icon;
  operador: string;
  resposta: string;
  retorno: string;
}

const EXEMPLOS: Exemplo[] = [
  {
    codigo: "1226-000142",
    assunto: "Caixa 2 não liga",
    local: "Loja 072 · Leblon",
    setor: "TI",
    Icone: IconDeviceDesktop,
    operador: "Suporte Lojas",
    resposta: "Reiniciamos o caixa pelo acesso remoto. Pode testar?",
    retorno: "Funcionou! Obrigado.",
  },
  {
    codigo: "1226-000143",
    assunto: "Nota fiscal rejeitada",
    local: "Loja 018 · Iguatemi",
    setor: "Fiscal",
    Icone: IconReceipt,
    operador: "Cabine Fiscal",
    resposta: "Corrigimos o NCM do produto e reenviamos a nota.",
    retorno: "Autorizada aqui. Valeu!",
  },
  {
    codigo: "1226-000144",
    assunto: "Ajuste no ponto de março",
    local: "Escritório · Comercial",
    setor: "Gente e Gestão",
    Icone: IconUsers,
    operador: "Gente e Gestão",
    resposta: "Ajuste feito. Já aparece no seu espelho de ponto.",
    retorno: "Perfeito, obrigada!",
  },
  {
    codigo: "1226-000145",
    assunto: "Impressora sem conexão",
    local: "Loja 031 · Morumbi",
    setor: "TI",
    Icone: IconPrinter,
    operador: "Redes Lojas",
    resposta: "Era o cabo de rede. Trocamos a porta do switch.",
    retorno: "Imprimindo de novo!",
  },
];

const PALAVRAS = ["TI", "Fiscal", "Gente e Gestão", "sistemas", "a sua loja"];

/** fases de cada chamado: 0 aberto · 1 digitando · 2 respondido · 3 resolvido */
const FASES = 4;
const TEMPO_FASE = 1700;

const STATUS = [
  { nome: "Aguardando", tom: "bg-sky-400/20 text-sky-100 ring-sky-300/40" },
  {
    nome: "Em andamento",
    tom: "bg-amber-400/20 text-amber-100 ring-amber-300/40",
  },
  {
    nome: "Em andamento",
    tom: "bg-amber-400/20 text-amber-100 ring-amber-300/40",
  },
  {
    nome: "Resolvido",
    tom: "bg-emerald-400/25 text-emerald-50 ring-emerald-300/50",
  },
];

function useRelogio(intervalo: number, parado: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (parado) return;
    const t = window.setInterval(() => setN((x) => x + 1), intervalo);
    return () => window.clearInterval(t);
  }, [intervalo, parado]);
  return n;
}

/* ---------- painel ---------- */

export function VitrineChamados() {
  const parado = Boolean(useReducedMotion());

  return (
    <aside className="relative hidden overflow-hidden bg-gradient-to-br from-marca-600 via-marca-700 to-[#1d1458] p-10 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col xl:px-12 [@media(max-height:760px)]:py-7">
      <Fundo parado={parado} />

      <div className="relative flex items-center gap-2.5">
        <Logo tamanho="lg" tom="claro" animacao="entrada" />
      </div>

      <div className="relative my-auto grid gap-8 py-6 [@media(max-height:760px)]:gap-6 [@media(max-height:760px)]:py-3">
        <Titulo parado={parado} />
        <Palco parado={parado} />
      </div>

      <Rodape />
    </aside>
  );
}

/* ---------- fundo: luzes que derivam + chamados subindo ---------- */

const FLUTUANTES = [
  { x: "12%", tam: 16, dur: 22, atraso: 0 },
  { x: "58%", tam: 20, dur: 26, atraso: 8 },
  { x: "86%", tam: 14, dur: 24, atraso: 15 },
];

function Fundo({ parado }: { parado: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <motion.div
        animate={parado ? undefined : { x: [0, 50, 0], y: [0, 30, 0] }}
        transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -top-32 -right-24 size-[28rem] rounded-full bg-fuchsia-400/25 blur-3xl"
      />
      <motion.div
        animate={parado ? undefined : { x: [0, -40, 0], y: [0, -40, 0] }}
        transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -bottom-40 -left-24 size-[30rem] rounded-full bg-sky-400/20 blur-3xl"
      />
      {!parado &&
        FLUTUANTES.map((f, i) => (
          <motion.span
            key={i}
            className="absolute bottom-0 text-white/10"
            style={{ left: f.x }}
            initial={{ y: 40, opacity: 0, rotate: -10 }}
            animate={{
              y: [40, -900],
              opacity: [0, 1, 1, 0],
              rotate: [-10, 15],
            }}
            transition={{
              duration: f.dur,
              delay: f.atraso,
              repeat: Infinity,
              ease: "linear",
            }}
          >
            <IconTicket size={f.tam} />
          </motion.span>
        ))}
    </div>
  );
}

/* ---------- título com o setor trocando ---------- */

function Titulo({ parado }: { parado: boolean }) {
  const n = useRelogio(2400, parado);
  const palavra = PALAVRAS[n % PALAVRAS.length];

  return (
    <div>
      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.5 } }}
        className="text-sm font-medium tracking-wide text-white/70"
      >
        A central de chamados da Shoulder
      </motion.p>
      <motion.h2
        initial={{ opacity: 0, y: 14 }}
        animate={{
          opacity: 1,
          y: 0,
          transition: { duration: 0.6, delay: 0.05, ease: EASE_SAIDA },
        }}
        className="mt-2 text-4xl leading-tight font-semibold tracking-tight [@media(max-height:760px)]:text-[2rem]"
      >
        Precisa de ajuda com
        {/* as duas palavras dividem a mesma célula: a que sai e a que entra, sem nada pular */}
        <span className="grid overflow-hidden pb-[0.1em]">
          <AnimatePresence initial={false}>
            <motion.span
              key={palavra}
              initial={{ y: "110%", opacity: 0 }}
              animate={{
                y: "0%",
                opacity: 1,
                transition: { duration: 0.55, ease: EASE_SAIDA },
              }}
              exit={{
                y: "-110%",
                opacity: 0,
                transition: { duration: 0.4, ease: "easeIn" },
              }}
              className="[grid-area:1/1] whitespace-nowrap"
            >
              <span className="bg-gradient-to-r from-white via-fuchsia-100 to-sky-200 bg-clip-text text-transparent">
                {palavra}
              </span>
              ?
            </motion.span>
          </AnimatePresence>
        </span>
      </motion.h2>
      <motion.p
        initial={{ opacity: 0, y: 14 }}
        animate={{
          opacity: 1,
          y: 0,
          transition: { duration: 0.6, delay: 0.12, ease: EASE_SAIDA },
        }}
        className="mt-3 max-w-md text-base text-white/70 [@media(max-height:760px)]:hidden"
      >
        Abra um chamado em poucos cliques. Ele cai direto na fila de quem
        resolve e você acompanha tudo por aqui.
      </motion.p>
    </div>
  );
}

/* ---------- palco: a vida de um chamado ---------- */

function Palco({ parado }: { parado: boolean }) {
  const n = useRelogio(TEMPO_FASE, parado);
  const passo = parado ? 2 : n;
  const exemplo = EXEMPLOS[Math.floor(passo / FASES) % EXEMPLOS.length];
  const fase = passo % FASES;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { duration: 0.7, delay: 0.2, ease: EASE_SAIDA },
      }}
      className="relative w-full max-w-md"
    >
      {/* pilha: outros chamados atrás */}
      <div className="absolute inset-x-3 -bottom-1.5 h-full rounded-2xl bg-white/[0.08] ring-1 ring-white/10" />

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={exemplo.codigo}
          initial={{ opacity: 0, y: 40, rotateX: -25, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1, transition: MOLA }}
          exit={{
            opacity: 0,
            x: 80,
            rotate: 6,
            transition: { duration: 0.35, ease: "easeIn" },
          }}
          style={{ transformPerspective: 900 }}
          className="relative rounded-2xl bg-white/[0.12] p-5 shadow-2xl shadow-black/25 ring-1 ring-white/20 backdrop-blur-md"
        >
          <CartaoChamado exemplo={exemplo} fase={fase} />
        </motion.div>
      </AnimatePresence>

      <Aviso fase={fase} exemplo={exemplo} />
    </motion.div>
  );
}

function CartaoChamado({ exemplo, fase }: { exemplo: Exemplo; fase: number }) {
  const status = STATUS[fase];
  const progresso = [0, 50, 50, 100][fase];
  const sla = [18, 38, 55, 62][fase];

  return (
    <>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/20">
          <exemplo.Icone size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[11px] text-white/60">
            #{exemplo.codigo} · {exemplo.setor}
          </p>
          <p className="truncate text-[15px] font-semibold">
            {exemplo.assunto}
          </p>
        </div>
        <div className="relative">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={status.nome}
              initial={{ opacity: 0, scale: 0.7, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: MOLA_VIVA }}
              exit={{ opacity: 0, scale: 0.8, y: -6 }}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset",
                status.tom,
              )}
            >
              {fase === 3 && <IconCheck size={12} />}
              {status.nome}
            </motion.span>
          </AnimatePresence>
          {fase === 3 && <Confete />}
        </div>
      </div>

      <p className="mt-1.5 pl-[3.25rem] text-xs text-white/55">
        {exemplo.local}
      </p>

      {/* linha do tempo */}
      <div className="mt-4">
        <div className="relative mx-2 h-1 rounded-full bg-white/15">
          <motion.div
            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-sky-300 via-amber-300 to-emerald-300"
            animate={{ width: `${progresso}%` }}
            transition={{ duration: 0.8, ease: EASE_SAIDA }}
          />
          {[0, 50, 100].map((p, i) => {
            const aceso = progresso >= p;
            return (
              <span
                key={p}
                className={cn(
                  "absolute top-1/2 grid size-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full ring-2 ring-white/30 transition-colors duration-500",
                  aceso ? "bg-white delay-300" : "bg-white/15",
                )}
                style={{ left: `${p}%` }}
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    aceso
                      ? ["bg-sky-500", "bg-amber-500", "bg-emerald-500"][i]
                      : "bg-transparent",
                  )}
                />
              </span>
            );
          })}
        </div>
        <div className="mt-2.5 flex justify-between text-[10px] font-medium tracking-wide text-white/55 uppercase">
          <span>Aberto</span>
          <span>Em andamento</span>
          <span>Resolvido</span>
        </div>
      </div>

      {/* conversa */}
      <div className="mt-4 flex h-[6.25rem] flex-col justify-end gap-1.5">
        <AnimatePresence initial={false}>
          {fase === 1 && (
            <Balao key="digitando" de={exemplo.operador}>
              <Digitando />
            </Balao>
          )}
          {fase >= 2 && (
            <Balao key="resposta" de={exemplo.operador}>
              {exemplo.resposta}
            </Balao>
          )}
          {fase === 3 && (
            <Balao key="retorno" lado="direita">
              {exemplo.retorno}
            </Balao>
          )}
        </AnimatePresence>
      </div>

      {/* SLA */}
      <div className="mt-4 flex items-center gap-2.5 text-[11px] text-white/70">
        <IconClockHour4 size={14} className="shrink-0" />
        <span className="shrink-0">SLA</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
          <motion.div
            className="h-full rounded-full bg-emerald-300"
            animate={{ width: `${sla}%` }}
            transition={{ duration: 1.2, ease: "easeInOut" }}
          />
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={fase === 3 ? "ok" : "corre"}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="w-24 shrink-0 text-right font-medium"
          >
            {fase === 3 ? "Dentro do prazo" : "No prazo"}
          </motion.span>
        </AnimatePresence>
      </div>
    </>
  );
}

function Balao({
  de,
  lado = "esquerda",
  children,
}: {
  de?: string;
  lado?: "esquerda" | "direita";
  children: React.ReactNode;
}) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: MOLA_VIVA }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      className={cn(
        "max-w-[85%] rounded-2xl px-3 py-1.5 text-xs leading-snug",
        lado === "esquerda"
          ? "self-start rounded-bl-md bg-white text-slate-800"
          : "self-end rounded-br-md bg-emerald-300/90 text-emerald-950",
      )}
    >
      {de && (
        <span className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold text-marca-600">
          <IconHeadset size={11} />
          {de}
        </span>
      )}
      {children}
    </motion.div>
  );
}

function Digitando() {
  return (
    <span className="flex h-4 items-center gap-1" aria-label="digitando">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-1.5 rounded-full bg-slate-400"
          animate={{ y: [0, -3, 0], opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </span>
  );
}

/** Pequena explosão de pontos quando o chamado é resolvido. */
function Confete() {
  const cores = ["#6ee7b7", "#fde68a", "#f0abfc", "#7dd3fc"];
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0">
      {Array.from({ length: 12 }).map((_, i) => {
        const ang = (i / 12) * Math.PI * 2;
        const dist = 34 + (i % 3) * 10;
        return (
          <motion.span
            key={i}
            className="absolute top-1/2 left-1/2 size-1.5 rounded-full"
            style={{ backgroundColor: cores[i % cores.length] }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{
              x: Math.cos(ang) * dist,
              y: Math.sin(ang) * dist,
              opacity: 0,
              scale: 0.4,
            }}
            transition={{ duration: 0.9, ease: "easeOut", delay: 0.15 }}
          />
        );
      })}
    </span>
  );
}

/** Aviso do sino que "chega" de fora do cartão. */
function Aviso({ fase, exemplo }: { fase: number; exemplo: Exemplo }) {
  const aviso =
    fase === 0
      ? {
          Icone: IconRoute,
          texto: `Novo chamado na fila de ${exemplo.operador}`,
          tom: "bg-marca-500",
        }
      : fase === 2
        ? {
            Icone: IconBell,
            texto: `${exemplo.operador} respondeu`,
            tom: "bg-sky-500",
          }
        : fase === 3
          ? {
              Icone: IconCircleCheck,
              texto: "Chamado resolvido",
              tom: "bg-emerald-500",
            }
          : null;

  return (
    <div className="pointer-events-none absolute -top-5 -right-4 z-10 xl:-right-10">
      <AnimatePresence mode="wait">
        {aviso && (
          <motion.div
            key={`${exemplo.codigo}-${fase}`}
            initial={{ opacity: 0, x: 30, scale: 0.85 }}
            animate={{ opacity: 1, x: 0, scale: 1, transition: MOLA_VIVA }}
            exit={{ opacity: 0, y: -10, transition: { duration: 0.2 } }}
            className="flex items-center gap-2 rounded-xl bg-white py-1.5 pr-3 pl-1.5 text-xs font-medium text-slate-800 shadow-xl shadow-black/25"
          >
            <motion.span
              className={cn(
                "grid size-6 place-items-center rounded-lg text-white",
                aviso.tom,
              )}
              animate={{ rotate: [0, -18, 14, -10, 6, 0] }}
              transition={{ duration: 0.7, delay: 0.15 }}
            >
              <aviso.Icone size={14} />
            </motion.span>
            {aviso.texto}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------- rodapé ---------- */

function Rodape() {
  return (
    <p className="relative text-xs text-white/45">
      © {new Date().getFullYear()} Shoulder · uso interno
    </p>
  );
}
