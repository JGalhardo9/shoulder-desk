/**
 * Dashboard: só dados. Números em destaque, criados × finalizados por mês e a
 * distribuição dos chamados em aberto. Clicar numa barra abre a lista filtrada.
 */
import { useGSAP } from "@gsap/react";
import {
  IconArrowUpRight,
  IconCircleCheck,
  IconClockHour4,
  IconAlarm,
  IconCheck,
  IconChevronDown,
  IconInbox,
  IconPlus,
  IconUsersGroup,
  IconWorld,
  IconTable,
  IconChartBar,
  IconTag,
  IconTicket,
  IconUser,
  type Icon,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { api } from "@/api/client";
import { useCadastroAtivo } from "@/api/opcoes";
import type { Indicadores, MembroEquipe } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Avatar } from "@/layout/MenuUsuario";
import { IconeEquipe } from "@/pages/chamados/iconesSetor";
import { Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { cn } from "@/ui/cn";
import { BarrasHorizontais, ColunasAgrupadas, Indicador, Legenda, TabelaGrupos, Variacao, type Serie } from "@/ui/graficos";
import { MOLA_VIVA, prefereMenosMovimento } from "@/ui/movimento";
import { NumeroAnimado } from "@/ui/NumeroAnimado";

gsap.registerPlugin(useGSAP);

const SERIES: Serie[] = [
  { nome: "Criados", cor: "var(--serie-1)" },
  { nome: "Finalizados", cor: "var(--serie-2)" },
];

const MES_CURTO = new Intl.DateTimeFormat("pt-BR", { month: "short" });
const MES_LONGO = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });

/** "2026-12" -> data no meio do mês (evita virar o mês por causa do fuso). */
const dataDoMes = (m: string) => new Date(`${m}-15T12:00:00`);

function horas(h: number | null): string {
  if (h === null) return "—";
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`;
  return `${(h / 24).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias`;
}

/** Luz que segue o mouse dentro do cartão (só decoração; reage ao gesto). */
function seguirMouse(e: PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
}

const CartaoLink = motion.create(Link);

function CardNumero({ titulo, valor, icone: Icone, tom, para, dica }: { titulo: string; valor: number; icone: Icon; tom: string; para: string; dica: string }) {
  return (
    <div data-anim="card">
      <CartaoLink
        to={para}
        onPointerMove={seguirMouse}
        whileHover="hover"
        whileTap={{ scale: 0.98 }}
        variants={{ hover: { y: -3 } }}
        transition={MOLA_VIVA}
        className="group relative block overflow-hidden rounded-2xl border border-borda bg-superficie p-5 shadow-sm shadow-black/5 transition-[border-color,box-shadow] duration-300 hover:border-borda-forte hover:shadow-xl hover:shadow-black/10"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: "radial-gradient(320px circle at var(--mx) var(--my), var(--brilho), transparent 70%)" }}
        />
        <div className="relative flex items-start justify-between">
          <span className={cn("flex size-10 items-center justify-center rounded-xl", tom)}>
            <motion.span variants={{ hover: { rotate: -10, scale: 1.1 } }} transition={MOLA_VIVA}>
              <Icone size={20} stroke={1.8} />
            </motion.span>
          </span>
          <motion.span variants={{ hover: { x: 2, y: -2, opacity: 1 } }} initial={{ opacity: 0.35 }} transition={MOLA_VIVA} className="text-suave">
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

function Painel({ titulo, subtitulo, acoes, children, className }: { titulo: string; subtitulo?: ReactNode; acoes?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div data-anim="painel" className={className}>
      <Cartao className="h-full p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">{titulo}</h2>
            {subtitulo && <p className="mt-0.5 text-xs text-suave">{subtitulo}</p>}
          </div>
          {acoes}
        </div>
        {children}
      </Cartao>
    </div>
  );
}

function AoVivo({ atualizando }: { atualizando: boolean }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-suave" aria-live="polite">
      <span className="relative flex size-2">
        <span className={cn("absolute inline-flex size-full rounded-full bg-emerald-500 opacity-60", atualizando && "animate-ping")} />
        <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
      </span>
      {atualizando ? "atualizando…" : "ao vivo · atualiza a cada 30 s"}
    </span>
  );
}

function PainelMensal({ dados }: { dados: Indicadores }) {
  const [tabela, setTabela] = useState(false);
  const grupos = dados.por_mes.map((m) => ({
    chave: m.mes,
    rotulo: MES_CURTO.format(dataDoMes(m.mes)).replace(".", ""),
    rotuloLongo: MES_LONGO.format(dataDoMes(m.mes)),
    valores: [m.criados, m.finalizados],
  }));
  const ano = dados.por_mes.reduce((a, m) => ({ c: a.c + m.criados, f: a.f + m.finalizados }), { c: 0, f: 0 });
  return (
    <Painel
      className="lg:col-span-2"
      titulo="Criados × finalizados por mês"
      subtitulo={`Últimos 12 meses · ${ano.c.toLocaleString("pt-BR")} criados, ${ano.f.toLocaleString("pt-BR")} finalizados`}
      acoes={
        <div className="flex items-center gap-3">
          {!tabela && <Legenda series={SERIES} />}
          <button
            type="button"
            onClick={() => setTabela((t) => !t)}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-borda px-2 text-xs text-suave transition-colors hover:border-borda-forte hover:text-texto"
          >
            {tabela ? <IconChartBar size={14} /> : <IconTable size={14} />}
            {tabela ? "Ver gráfico" : "Ver tabela"}
          </button>
        </div>
      }
    >
      {tabela ? <TabelaGrupos series={SERIES} grupos={grupos} /> : <ColunasAgrupadas series={SERIES} grupos={grupos} />}
    </Painel>
  );
}

function PainelPeriodo({ dados }: { dados: Indicadores }) {
  const { ultimos_30_dias: atual, anteriores_30_dias: antes, hoje } = dados;
  return (
    <Painel titulo="Últimos 30 dias" subtitulo={`Hoje: ${hoje.criados} criados · ${hoje.finalizados} finalizados`}>
      <div className="flex flex-col gap-5">
        <Indicador
          icone={<IconPlus size={14} />}
          rotulo="Chamados criados"
          valor={<NumeroAnimado valor={atual.criados} />}
          detalhe={<Variacao atual={atual.criados} anterior={antes.criados} subirEhBom={null} />}
        />
        <div className="h-px bg-borda" />
        <Indicador
          icone={<IconCircleCheck size={14} />}
          rotulo="Chamados finalizados"
          valor={<NumeroAnimado valor={atual.finalizados} />}
          detalhe={<Variacao atual={atual.finalizados} anterior={antes.finalizados} subirEhBom />}
        />
        <div className="h-px bg-borda" />
        <Indicador
          icone={<IconClockHour4 size={14} />}
          rotulo="Tempo médio até finalizar"
          valor={horas(dados.tempo_medio_solucao_horas)}
          detalhe={<span className="text-xs text-suave">da abertura à solução, em horas corridas</span>}
        />
      </div>
    </Painel>
  );
}

function Conteudo({ dados }: { dados: Indicadores }) {
  const raiz = useRef<HTMLDivElement>(null);
  const navegar = useNavigate();
  // com uma equipe só filtrada, os atalhos já abrem a lista dessa equipe
  const umaEquipe: Record<string, string> = dados.grupos_ids.length === 1 ? { grupo_id: String(dados.grupos_ids[0]) } : {};
  const filtrado = dados.grupos_ids.length > 0;
  const lista = (filtro: Record<string, string>) => navegar(`/chamados?${new URLSearchParams({ ...umaEquipe, ...filtro })}`);
  const link = (filtro: Record<string, string>) => `/chamados?${new URLSearchParams({ ...umaEquipe, ...filtro })}`;

  // entrada coreografada: cartões em cascata, depois os painéis
  useGSAP(
    () => {
      if (prefereMenosMovimento()) return;
      gsap
        .timeline({ defaults: { ease: "power3.out" } })
        .from("[data-anim='card']", { y: 24, opacity: 0, scale: 0.97, duration: 0.7, stagger: 0.07 })
        .from("[data-anim='painel']", { y: 24, opacity: 0, duration: 0.7, stagger: 0.08 }, "-=0.5");
    },
    { scope: raiz },
  );

  return (
    <div ref={raiz} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CardNumero titulo="Em aberto" dica={filtrado ? "Chamados ativos da equipe" : "Todos os chamados ativos"} valor={dados.em_aberto} icone={IconTicket} tom="bg-marca-500/12 text-marca-400" para={link({ aba: "em_aberto" })} />
        <CardNumero titulo="Meus chamados" dica="Atribuídos a você" valor={dados.meus} icone={IconUser} tom="bg-emerald-500/12 text-emerald-500" para={link({ aba: "meus" })} />
        <CardNumero titulo="Na fila" dica="Esperando alguém assumir" valor={dados.na_fila} icone={IconInbox} tom="bg-amber-500/12 text-amber-500" para={link({ aba: "em_aberto" })} />
        {filtrado ? (
          <CardNumero titulo="Prazo vencido" dica="Em aberto com o SLA estourado" valor={dados.sla_vencido} icone={IconAlarm} tom="bg-rose-500/12 text-rose-500" para={link({ aba: "em_aberto" })} />
        ) : (
          <CardNumero titulo="Não categorizados" dica="Sem equipe definida" valor={dados.nao_categorizados} icone={IconTag} tom="bg-fuchsia-500/12 text-fuchsia-400" para="/chamados?aba=nao_categorizados" />
        )}
      </div>

      {filtrado && <PainelEquipe membros={dados.membros} />}

      <div className="grid gap-4 lg:grid-cols-3">
        <PainelMensal dados={dados} />
        <PainelPeriodo dados={dados} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Painel titulo="Em aberto por status" subtitulo="Clique para ver os chamados">
          <BarrasHorizontais
            total={dados.em_aberto}
            vazio="Nenhum chamado em aberto."
            barras={dados.por_status.map((f) => ({ chave: f.id ?? f.nome, rotulo: f.nome, valor: f.total, aoClicar: () => f.id && lista({ status_id: String(f.id) }) }))}
          />
        </Painel>
        <Painel titulo="Em aberto por prioridade" subtitulo="Da mais urgente para a menos">
          <BarrasHorizontais
            total={dados.em_aberto}
            vazio="Nenhum chamado em aberto."
            barras={dados.por_prioridade.map((f) => ({ chave: f.id ?? f.nome, rotulo: f.nome, valor: f.total, marcador: f.cor, aoClicar: () => f.id && lista({ prioridade_id: String(f.id) }) }))}
          />
        </Painel>
        <Painel titulo="Em aberto por equipe" subtitulo="Quem está com cada chamado">
          <BarrasHorizontais
            total={dados.em_aberto}
            vazio="Nenhum chamado em aberto."
            barras={dados.por_grupo.map((f) => ({
              chave: f.id ?? "sem",
              rotulo: f.nome,
              valor: f.total,
              aoClicar: () => (f.id ? lista({ grupo_id: String(f.id) }) : lista({ aba: "nao_categorizados" })),
            }))}
          />
        </Painel>
      </div>

      <Painel titulo="Assuntos mais pedidos" subtitulo="Chamados criados nos últimos 30 dias">
        <BarrasHorizontais
          total={dados.ultimos_30_dias.criados}
          vazio="Nenhum chamado criado nos últimos 30 dias."
          barras={dados.principais_assuntos.map((f) => ({ chave: f.id ?? "livre", rotulo: f.nome, valor: f.total }))}
        />
      </Painel>
    </div>
  );
}

function Esqueleto() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="esqueleto h-[172px] rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="esqueleto h-80 rounded-2xl lg:col-span-2" />
        <div className="esqueleto h-80 rounded-2xl" />
      </div>
    </div>
  );
}

interface OpcaoEquipe {
  valor: string;
  rotulo: string;
  detalhe?: string;
  secao: string;
  geral?: boolean;
  icone?: string | null;
}

/** Escolha da equipe: botão no topo que abre uma lista agrupada (suas equipes / geral). */
function SeletorEquipe({ valor, opcoes, aoMudar }: { valor: string; opcoes: OpcaoEquipe[]; aoMudar: (v: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const atual = opcoes.find((o) => o.valor === valor) ?? opcoes[0];

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => !caixa.current?.contains(e.target as Node) && setAberto(false);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  const secoes = [...new Set(opcoes.map((o) => o.secao))];
  const Imagem = ({ o, size }: { o?: OpcaoEquipe; size: number }) =>
    o?.geral ? <IconWorld size={size} /> : <IconeEquipe nome={o?.icone} size={size} />;

  return (
    <div ref={caixa} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-label={`Equipe: ${atual?.rotulo ?? ""}`}
        onClick={() => setAberto((a) => !a)}
        className={cn(
          "flex h-9 items-center gap-2 rounded-xl border border-borda bg-superficie pr-2.5 pl-2 text-sm font-medium shadow-sm transition-colors hover:border-borda-forte",
          aberto && "border-marca-500/60",
        )}
      >
        <span className="grid size-6 place-items-center rounded-lg bg-marca-500/12 text-marca-500">
          <Imagem o={atual} size={14} />
        </span>
        <span className="max-w-48 truncate">{atual?.rotulo}</span>
        <IconChevronDown size={15} className={cn("text-suave transition-transform duration-200", aberto && "rotate-180")} />
      </button>

      <AnimatePresence>
        {aberto && (
          <motion.div
            role="listbox"
            aria-label="Equipe"
            data-lenis-prevent
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.16 } }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
            className="absolute top-full right-0 z-30 mt-2 max-h-96 w-72 origin-top-right overflow-y-auto overscroll-contain rounded-xl border border-borda bg-superficie p-1.5 shadow-xl"
          >
            {secoes.map((secao) => (
              <div key={secao} className="border-t border-borda py-1 first:border-t-0">
                <p className="px-2 pt-1 pb-1 text-[10px] font-semibold tracking-wider text-suave uppercase">{secao}</p>
                {opcoes
                  .filter((o) => o.secao === secao)
                  .map((o) => {
                    const marcado = o.valor === atual?.valor;
                    return (
                      <button
                        key={o.valor}
                        type="button"
                        role="option"
                        aria-selected={marcado}
                        onClick={() => {
                          aoMudar(o.valor);
                          setAberto(false);
                        }}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-superficie-2",
                          marcado && "bg-superficie-2",
                        )}
                      >
                        <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", o.geral ? "bg-sky-500/12 text-sky-500" : "bg-marca-500/12 text-marca-500")}>
                          <Imagem o={o} size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cn("block truncate text-sm", marcado && "font-medium")}>{o.rotulo}</span>
                          {o.detalhe && <span className="block truncate text-[11px] text-suave">{o.detalhe}</span>}
                        </span>
                        {marcado && <IconCheck size={15} className="shrink-0 text-marca-500" />}
                      </button>
                    );
                  })}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** "minhas" = as equipes da pessoa (o coordenador vê a dele); "todas"; ou o id de uma equipe. */
function useEquipe() {
  const { usuario } = useUsuario();
  const [params, setParams] = useSearchParams();
  const grupos = useCadastroAtivo("grupos");
  const minhas = usuario?.grupos_ids ?? [];
  const admin = usuario?.perfil === "A";
  const padrao = minhas.length ? "minhas" : "todas";
  const pedido = params.get("equipe");
  // endereço com equipe que não é da pessoa (ex.: link de outro coordenador) volta para as suas
  const permitido =
    !minhas.length || pedido === "minhas" || (pedido === "todas" && admin) || minhas.includes(Number(pedido));
  const valor = pedido && permitido ? pedido : padrao;

  const ids = valor === "minhas" ? minhas : valor === "todas" ? [] : [Number(valor)];
  // coordenador pedindo a geral: a API precisa saber (sem isso, "nenhuma equipe" = as dele)
  const geral = valor === "todas" && minhas.length > 0;
  const icone = (id: number) => (grupos.data?.find((g) => g.id === id) as { icone?: string | null } | undefined)?.icone;
  const nomes = (lista: number[]) =>
    lista.map((id) => grupos.data?.find((g) => g.id === id)?.nome).filter(Boolean).join(", ");

  // quem tem equipe em Acessos só vê as suas (a API também confere); sem equipe = visão geral
  const geralOpcao: OpcaoEquipe = { valor: "todas", rotulo: "Visão geral", detalhe: "Todas as equipes somadas", secao: "Geral", geral: true };
  const opcoes: OpcaoEquipe[] = minhas.length
    ? [
        {
          valor: "minhas",
          rotulo: minhas.length === 1 ? nomes(minhas) || "Minha equipe" : "Todas as minhas equipes",
          detalhe: minhas.length === 1 ? "Sua equipe, com a lista por pessoa" : nomes(minhas),
          secao: minhas.length === 1 ? "Sua equipe" : "Suas equipes",
          icone: minhas.length === 1 ? icone(minhas[0]) : null,
        },
        ...(minhas.length > 1 ? minhas.map((id) => ({ valor: String(id), rotulo: nomes([id]) || "…", secao: "Suas equipes", icone: icone(id) })) : []),
        ...(admin ? [geralOpcao] : []),
      ]
    : [geralOpcao, ...(grupos.data ?? []).map((g) => ({ valor: String(g.id), rotulo: g.nome, secao: "Equipes", icone: icone(g.id) }))];
  const descricao = ids.length ? `Indicadores de ${nomes(ids) || "…"}` : "Indicadores de todas as equipes";

  function mudar(v: string) {
    const novo = new URLSearchParams(params);
    if (v === padrao) novo.delete("equipe");
    else novo.set("equipe", v);
    setParams(novo, { replace: true });
  }
  return { valor, ids, geral, opcoes, descricao, mudar };
}

export function Dashboard() {
  const equipe = useEquipe();
  const { data, error, isPending, isFetching } = useQuery({
    queryKey: ["chamados", "indicadores", equipe.ids, equipe.geral],
    queryFn: () => {
      const q = new URLSearchParams();
      equipe.ids.forEach((id) => q.append("grupo_ids", String(id)));
      if (equipe.geral) q.set("geral", "true");
      return api<Indicadores>(`/indicadores?${q}`);
    },
    refetchInterval: 30_000,
    placeholderData: (anterior) => anterior,
  });

  return (
    <Pagina
      titulo="Dashboard"
      descricao={equipe.descricao}
      acoes={
        <div className="flex items-center gap-3">
          <AoVivo atualizando={isFetching && !isPending} />
          <SeletorEquipe valor={equipe.valor} opcoes={equipe.opcoes} aoMudar={equipe.mudar} />
        </div>
      }
    >
      {isPending ? <Esqueleto /> : error ? <ErroCarregar erro={error} /> : <Conteudo key={equipe.valor} dados={data} />}
    </Pagina>
  );
}

/* ---------- equipe: uma linha por pessoa ---------- */

function PainelEquipe({ membros }: { membros: MembroEquipe[] }) {
  const maiorCarga = Math.max(1, ...membros.map((m) => m.em_aberto));
  return (
    <Painel
      titulo="Equipe"
      subtitulo="Carga de agora e entregas dos últimos 30 dias, por pessoa"
      acoes={
        <span className="flex items-center gap-1.5 text-xs text-suave">
          <IconUsersGroup size={15} />
          {membros.length} {membros.length === 1 ? "pessoa" : "pessoas"}
        </span>
      }
    >
      {membros.length === 0 ? (
        <p className="py-6 text-center text-sm text-suave">
          Ninguém nesta equipe ainda. Inclua as pessoas na tela Acessos.
        </p>
      ) : (
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-xs text-suave">
              <tr className="text-left">
                <th className="px-2 pb-2 font-medium">Pessoa</th>
                <th className="px-2 pb-2 font-medium">Com ela agora</th>
                <th className="px-2 pb-2 text-right font-medium">Atrasados</th>
                <th className="px-2 pb-2 text-right font-medium">Resolvidos (30 dias)</th>
                <th className="px-2 pb-2 text-right font-medium">Tempo médio</th>
                <th className="px-2 pb-2 text-right font-medium">No prazo</th>
              </tr>
            </thead>
            <tbody>
              {membros.map((m, i) => (
                <motion.tr
                  key={m.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: 0.15 + i * 0.04 } }}
                  className="border-t border-borda"
                >
                  <td className="px-2 py-2.5">
                    <span className="flex items-center gap-2.5">
                      <Avatar nome={m.nome} className="size-7 text-[10px]" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{m.nome}</span>
                        <span className="block text-[11px] text-suave">{m.perfil === "A" ? "Coordenação" : "Atendimento"}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="flex items-center gap-2">
                      <span className="w-6 text-right font-semibold tabular-nums">{m.em_aberto}</span>
                      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-superficie-2">
                        <motion.span
                          className="block h-full rounded-full bg-marca-500"
                          initial={{ width: 0 }}
                          animate={{ width: `${(m.em_aberto / maiorCarga) * 100}%` }}
                          transition={{ duration: 0.7, delay: 0.2 + i * 0.04 }}
                        />
                      </span>
                    </span>
                  </td>
                  <td className={cn("px-2 py-2.5 text-right tabular-nums", m.atrasados > 0 ? "font-semibold text-rose-500" : "text-suave")}>
                    {m.atrasados}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{m.resolvidos_30_dias}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{horas(m.tempo_medio_solucao_horas)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">
                    {m.sla_cumprido_pct === null ? (
                      <span className="text-suave">—</span>
                    ) : (
                      <span
                        className={cn(
                          "font-medium",
                          m.sla_cumprido_pct >= 90 ? "text-emerald-600 dark:text-emerald-400" : m.sla_cumprido_pct >= 70 ? "text-amber-600 dark:text-amber-400" : "text-rose-500",
                        )}
                      >
                        {m.sla_cumprido_pct}%
                      </span>
                    )}
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Painel>
  );
}
