import { useGSAP } from "@gsap/react";
import {
  IconArrowUpRight,
  IconCalendarEvent,
  IconInbox,
  IconList,
  IconPlus,
  IconTag,
  IconTicket,
  IconUser,
  type Icon,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { motion } from "motion/react";
import { useRef, type PointerEvent } from "react";
import { Link } from "react-router";

import { api } from "@/api/client";
import type { Contadores } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { cn } from "@/ui/cn";
import { MOLA_VIVA, prefereMenosMovimento } from "@/ui/movimento";
import { NumeroAnimado } from "@/ui/NumeroAnimado";

gsap.registerPlugin(useGSAP);

function saudacao(): string {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function hoje(): string {
  const texto = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Luz que segue o mouse dentro do cartão (só decoração; reage ao gesto). */
function seguirMouse(e: PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
}

const CartaoLink = motion.create(Link);

function CardNumero({ titulo, valor, icone: Icone, tom, para, dica }: {
  titulo: string;
  valor: number;
  icone: Icon;
  tom: string;
  para: string;
  dica: string;
}) {
  return (
    <div data-anim="card">
      <CartaoLink
        to={para}
        onPointerMove={seguirMouse}
        whileHover="hover"
        whileTap={{ scale: 0.98 }}
        variants={{ hover: { y: -3 } }}
        transition={MOLA_VIVA}
        className={cn(
          "group relative block overflow-hidden rounded-2xl border border-borda bg-superficie p-5 shadow-sm shadow-black/5",
          "transition-[border-color,box-shadow] duration-300 hover:border-borda-forte hover:shadow-xl hover:shadow-black/10",
        )}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: "radial-gradient(320px circle at var(--mx) var(--my), var(--brilho), transparent 70%)" }}
        />
        <div className="relative flex items-start justify-between">
          <span className={cn("flex size-10 items-center justify-center rounded-xl", tom)}>
            {/* ação secundária: o ícone dá um leve giro quando o cartão é apontado */}
            <motion.span variants={{ hover: { rotate: -10, scale: 1.1 } }} transition={MOLA_VIVA}>
              <Icone size={20} stroke={1.8} />
            </motion.span>
          </span>
          <motion.span
            variants={{ hover: { x: 2, y: -2, opacity: 1 } }}
            initial={{ opacity: 0.35 }}
            transition={MOLA_VIVA}
            className="text-suave"
          >
            <IconArrowUpRight size={18} />
          </motion.span>
        </div>
        <NumeroAnimado valor={valor} className="relative mt-5 block text-4xl font-semibold tracking-tight" />
        <p className="relative mt-1 text-sm font-medium">{titulo}</p>
        <p className="relative mt-0.5 text-xs text-suave">{dica}</p>
      </CartaoLink>
    </div>
  );
}

function EsqueletoDashboard() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Carregando">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="esqueleto h-[172px] rounded-2xl" />
        ))}
      </div>
      <div className="esqueleto h-64 rounded-2xl" />
    </div>
  );
}

/**
 * Em aberto por status: uma série só (quantidade), então uma cor só — a cor da
 * marca. Os valores ficam no texto, ao lado da barra, nunca só na cor.
 */
function PainelStatus({ porStatus, total }: { porStatus: [string, number][]; total: number }) {
  const maior = Math.max(1, ...porStatus.map(([, n]) => n));
  return (
    <Cartao className="p-5 sm:p-6">
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">Em aberto por status</h2>
        <span className="text-xs text-suave">
          {total} {total === 1 ? "chamado" : "chamados"}
        </span>
      </div>
      {porStatus.length === 0 ? (
        <p className="py-10 text-center text-sm text-suave">Nenhum chamado em aberto. 🎉</p>
      ) : (
        <ul className="mt-5 flex flex-col gap-1">
          {porStatus.map(([status, n]) => (
            <li
              key={status}
              title={`${status}: ${n} (${Math.round((n / total) * 100)}%)`}
              className="group -mx-2 rounded-lg px-2 py-2 transition-colors hover:bg-superficie-2"
            >
              <div className="mb-1.5 flex items-center justify-between text-sm">
                <span>{status}</span>
                <span className="font-medium tabular-nums">
                  {n}
                  <span className="ml-1.5 text-xs font-normal text-suave">{Math.round((n / total) * 100)}%</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-superficie-2 group-hover:bg-borda">
                <div
                  data-anim="barra"
                  className="h-full rounded-full bg-marca-500 transition-[width] duration-700 ease-saida"
                  style={{ width: `${(n / maior) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}

function Atalho({ para, icone: Icone, titulo, texto }: { para: string; icone: Icon; titulo: string; texto: string }) {
  return (
    <Link
      to={para}
      className="group flex items-center gap-3 rounded-xl p-2.5 transition-colors hover:bg-superficie-2"
    >
      <span className="flex size-9 items-center justify-center rounded-lg border border-borda bg-superficie text-suave transition-colors group-hover:border-marca-500/40 group-hover:text-marca-400">
        <Icone size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{titulo}</span>
        <span className="block truncate text-xs text-suave">{texto}</span>
      </span>
      <IconArrowUpRight
        size={16}
        className="text-suave opacity-0 transition-all duration-200 ease-saida group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
      />
    </Link>
  );
}

function Conteudo({ data, atualizando }: { data: Contadores; atualizando: boolean }) {
  const raiz = useRef<HTMLDivElement>(null);
  const porStatus = Object.entries(data.por_status).sort((a, b) => b[1] - a[1]);

  // Entrada coreografada com GSAP: cartões em cascata, depois os painéis,
  // e as barras crescem a partir da base (sobreposição de ações).
  useGSAP(
    () => {
      if (prefereMenosMovimento()) return;
      gsap
        .timeline({ defaults: { ease: "power3.out" } })
        .from("[data-anim='card']", { y: 24, opacity: 0, scale: 0.97, duration: 0.7, stagger: 0.07 })
        .from("[data-anim='painel']", { y: 24, opacity: 0, duration: 0.7, stagger: 0.08 }, "-=0.5")
        .from("[data-anim='barra']", { scaleX: 0, transformOrigin: "left center", duration: 0.9, stagger: 0.06, ease: "expo.out" }, "-=0.45");
    },
    { scope: raiz },
  );

  return (
    <div ref={raiz} className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CardNumero titulo="Em aberto" dica="Todos os chamados ativos" valor={data.em_aberto} icone={IconTicket} tom="bg-marca-500/12 text-marca-400" para="/chamados?aba=em_aberto" />
        <CardNumero titulo="Meus chamados" dica="Atribuídos a você" valor={data.meus} icone={IconUser} tom="bg-emerald-500/12 text-emerald-500" para="/chamados?aba=meus" />
        <CardNumero titulo="Na fila" dica="Esperando alguém assumir" valor={data.na_fila} icone={IconInbox} tom="bg-amber-500/12 text-amber-500" para="/chamados?aba=na_fila" />
        <CardNumero titulo="Não categorizados" dica="Sem categoria definida" valor={data.nao_categorizados} icone={IconTag} tom="bg-fuchsia-500/12 text-fuchsia-400" para="/chamados?aba=nao_categorizados" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div data-anim="painel" className="lg:col-span-2">
          <PainelStatus porStatus={porStatus} total={data.em_aberto} />
        </div>
        <div data-anim="painel">
          <Cartao className="h-full p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Atalhos</h2>
              <span className="flex items-center gap-1.5 text-[11px] text-suave" aria-live="polite">
                <span className="relative flex size-2">
                  <span className={cn("absolute inline-flex size-full rounded-full bg-emerald-500 opacity-60", atualizando ? "animate-ping" : "")} />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                </span>
                {atualizando ? "atualizando…" : "ao vivo"}
              </span>
            </div>
            <div className="mt-4 flex flex-col gap-1">
              <Atalho para="/chamados/novo" icone={IconPlus} titulo="Abrir chamado" texto="Registrar um novo atendimento" />
              <Atalho para="/chamados" icone={IconList} titulo="Lista de chamados" texto="Filtrar, assumir e responder" />
              <Atalho para="/agenda" icone={IconCalendarEvent} titulo="Agenda" texto="Atendimentos agendados" />
            </div>
          </Cartao>
        </div>
      </div>
    </div>
  );
}

export function Dashboard() {
  const { usuario } = useUsuario();
  const { data, error, isPending, isFetching } = useQuery({
    queryKey: ["chamados", "contadores"],
    queryFn: () => api<Contadores>("/chamados/contadores"),
    refetchInterval: 30_000, // atualiza sozinho a cada 30 s
  });

  const primeiroNome = usuario?.nome.split(" ")[0] ?? "";

  return (
    <Pagina
      titulo={`${saudacao()}, ${primeiroNome}`}
      descricao={`${hoje()} · visão geral dos chamados em aberto`}
    >
      {isPending ? <EsqueletoDashboard /> : error ? <ErroCarregar erro={error} /> : <Conteudo data={data} atualizando={isFetching} />}
    </Pagina>
  );
}
