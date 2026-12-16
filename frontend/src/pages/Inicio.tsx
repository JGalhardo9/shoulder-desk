/**
 * Início: a primeira tela depois de entrar. Diz o que precisa de atenção agora
 * e leva à ação (criar, buscar, atender). Os números e gráficos ficam no Dashboard.
 */
import {
  IconArrowRight,
  IconCircleCheck,
  IconInbox,
  IconMessageCircleQuestion,
  IconPlus,
  IconSearch,
  IconSparkles,
  IconUser,
  type Icon,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";

import { api } from "@/api/client";
import type {
  Aba,
  ChamadoItem,
  Contadores,
  Indicadores,
  PaginaChamados,
} from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Bloco, ErroCarregar } from "@/components/Pagina";
import { Codigo, SeloPrioridade, SeloStatus } from "@/pages/chamados/visual";
import { Botao } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { formatarDataHora, tempoRelativo } from "@/ui/formato";
import { cascata, MOLA_VIVA } from "@/ui/movimento";
import { NumeroAnimado } from "@/ui/NumeroAnimado";

function saudacao(): string {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function hoje(): string {
  const texto = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

function useChamados(aba: Aba, tamanho = 5) {
  return useQuery({
    queryKey: ["chamados", "inicio", aba, tamanho],
    queryFn: () =>
      api<PaginaChamados>("/chamados", { params: { aba, tamanho } }),
    refetchInterval: 30_000,
  });
}

/* ---------------- peças ---------------- */

/** Faixa de boas-vindas com busca e o botão principal. */
function Destaque({
  titulo,
  resumo,
  children,
  lateral,
}: {
  titulo: string;
  resumo: ReactNode;
  children?: ReactNode;
  lateral?: ReactNode;
}) {
  const navegar = useNavigate();
  const [busca, setBusca] = useState("");

  function buscar(e: FormEvent) {
    e.preventDefault();
    const termo = busca.trim();
    navegar(
      termo
        ? `/chamados?${new URLSearchParams({ aba: "todos", busca: termo })}`
        : "/chamados",
    );
  }

  return (
    <section className="relative overflow-hidden rounded-3xl border border-borda bg-superficie p-6 sm:p-8">
      {/* luzes de fundo (decoração) */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-marca-500/20 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-sky-500/10 blur-3xl"
      />

      <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div className="flex flex-col gap-5">
          <div>
            <p className="text-sm font-medium text-suave">{hoje()}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">
              {titulo}
            </h1>
            <p className="mt-2 max-w-xl text-[15px] text-suave">{resumo}</p>
          </div>
          <form
            onSubmit={buscar}
            className="flex max-w-xl flex-col gap-2 sm:flex-row"
          >
            <label className="group flex h-11 flex-1 items-center gap-2 rounded-xl border border-borda bg-superficie-2/60 px-3 transition-[border-color,box-shadow] focus-within:border-marca-500/70 focus-within:shadow-[0_0_0_4px_rgb(109_93_252/0.15)]">
              <IconSearch
                size={17}
                className="text-suave group-focus-within:text-marca-400"
              />
              <input
                value={busca}
                onChange={(e) => setBusca(e.currentTarget.value)}
                placeholder="Buscar por código, assunto ou solicitante"
                aria-label="Buscar chamado"
                className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-suave/70"
              />
            </label>
            {children}
          </form>
        </div>
        {lateral}
      </div>
    </section>
  );
}

function Numero({
  rotulo,
  valor,
  icone: Icone,
  tom,
  para,
}: {
  rotulo: string;
  valor: number;
  icone: Icon;
  tom: string;
  para: string;
}) {
  return (
    <motion.div whileHover={{ y: -2 }} transition={MOLA_VIVA}>
      <Link
        to={para}
        className="flex items-center gap-3 rounded-2xl border border-borda bg-superficie/70 px-4 py-3 backdrop-blur transition-colors hover:border-borda-forte"
      >
        <span
          className={cn(
            "flex size-9 items-center justify-center rounded-xl",
            tom,
          )}
        >
          <Icone size={18} />
        </span>
        <span>
          <NumeroAnimado
            valor={valor}
            className="block text-xl leading-tight font-semibold"
          />
          <span className="text-xs whitespace-nowrap text-suave">{rotulo}</span>
        </span>
      </Link>
    </motion.div>
  );
}

function LinhaChamado({
  c,
  mostrarSolicitante,
}: {
  c: ChamadoItem;
  mostrarSolicitante: boolean;
}) {
  return (
    <li>
      <Link
        to={`/chamados/${c.id}`}
        className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-superficie-2"
      >
        <SeloPrioridade prioridade={c.prioridade} compacto />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium group-hover:text-marca-500">
            {c.assunto}
          </span>
          <span className="flex items-center gap-2 text-xs text-suave">
            <Codigo
              codigo={c.codigo}
              className="shrink-0 text-[11.5px] whitespace-nowrap"
            />
            <span>·</span>
            <span className="truncate">
              {mostrarSolicitante
                ? c.solicitante.nome
                : (c.operador?.nome ?? c.grupo?.nome ?? "aguardando a equipe")}
            </span>
            <span>·</span>
            {/* a lista é ordenada pela abertura: o tempo mostrado é o mesmo (a última mexida fica no balão) */}
            <span
              className="shrink-0"
              title={`Aberto em ${formatarDataHora(c.criado_em)} · última atualização ${formatarDataHora(c.atualizado_em)}`}
            >
              {tempoRelativo(c.criado_em)}
            </span>
          </span>
        </span>
        <SeloStatus status={c.status} className="hidden sm:inline-flex" />
      </Link>
    </li>
  );
}

function ListaCurta({
  titulo,
  icone: Icone,
  tom,
  consulta,
  vazio,
  verTodos,
  mostrarSolicitante,
  filtro,
}: {
  titulo: string;
  icone: Icon;
  tom: string;
  consulta: ReturnType<typeof useChamados>;
  vazio: string;
  verTodos: string;
  mostrarSolicitante: boolean;
  filtro?: (c: ChamadoItem) => boolean;
}) {
  const itens = (consulta.data?.itens ?? [])
    .filter(filtro ?? (() => true))
    .slice(0, 5);
  const total = filtro ? itens.length : (consulta.data?.total ?? 0);
  return (
    <Bloco className="flex h-full flex-col rounded-2xl border border-borda bg-superficie p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2.5 px-1">
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-lg",
            tom,
          )}
        >
          <Icone size={17} />
        </span>
        <h2 className="font-semibold">{titulo}</h2>
        {consulta.data && (
          <span className="rounded-full bg-superficie-2 px-2 py-0.5 text-xs text-suave tabular-nums">
            {total}
          </span>
        )}
        <Link
          to={verTodos}
          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-suave hover:text-texto"
        >
          Ver todos <IconArrowRight size={13} />
        </Link>
      </div>
      {consulta.error ? (
        <ErroCarregar erro={consulta.error} />
      ) : consulta.isPending ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="esqueleto h-12 rounded-xl" />
          ))}
        </div>
      ) : itens.length === 0 ? (
        <p className="flex flex-1 items-center justify-center py-8 text-center text-sm text-suave">
          {vazio}
        </p>
      ) : (
        <ul className="-mx-1 flex flex-col">
          {itens.map((c) => (
            <LinhaChamado
              key={c.id}
              c={c}
              mostrarSolicitante={mostrarSolicitante}
            />
          ))}
        </ul>
      )}
    </Bloco>
  );
}

/* ---------------- operador ---------------- */

function InicioOperador({ nome }: { nome: string }) {
  const navegar = useNavigate();
  const contadores = useQuery({
    queryKey: ["chamados", "contadores"],
    queryFn: () => api<Contadores>("/chamados/contadores"),
    refetchInterval: 30_000,
  });
  const indicadores = useQuery({
    queryKey: ["chamados", "indicadores"],
    queryFn: () => api<Indicadores>("/indicadores"),
    refetchInterval: 30_000,
  });
  const meus = useChamados("meus");
  const fila = useChamados("na_fila");
  const recentes = useChamados("todos");

  const c = contadores.data;
  const resumo = c
    ? c.meus + c.na_fila === 0
      ? "Nada pendente com você e a fila está vazia. Bom momento para revisar os chamados em andamento."
      : `Você tem ${plural(c.meus, "chamado", "chamados")} com você e ${plural(c.na_fila, "chamado esperando", "chamados esperando")} na fila.`
    : "Carregando o resumo do dia…";

  return (
    <div className="flex flex-col gap-6">
      <Destaque
        titulo={`${saudacao()}, ${nome}`}
        resumo={resumo}
        lateral={
          c && (
            <div className="grid grid-cols-2 gap-3 lg:w-[22rem]">
              <Numero
                rotulo="Com você"
                valor={c.meus}
                icone={IconUser}
                tom="bg-emerald-500/12 text-emerald-500"
                para="/chamados?aba=meus"
              />
              <Numero
                rotulo="Na fila"
                valor={c.na_fila}
                icone={IconInbox}
                tom="bg-amber-500/12 text-amber-500"
                para="/chamados?aba=em_aberto"
              />
              <Numero
                rotulo="Criados hoje"
                valor={indicadores.data?.hoje.criados ?? 0}
                icone={IconSparkles}
                tom="bg-sky-500/12 text-sky-500"
                para="/chamados?aba=todos"
              />
              <Numero
                rotulo="Finalizados hoje"
                valor={indicadores.data?.hoje.finalizados ?? 0}
                icone={IconCircleCheck}
                tom="bg-marca-500/12 text-marca-400"
                para="/chamados?aba=encerrados"
              />
            </div>
          )
        }
      >
        <Botao
          type="button"
          icone={<IconPlus size={16} />}
          onClick={() =>
            navegar("/chamados/novo", { state: { voltarPara: "/" } })
          }
          className="h-11"
        >
          Criar chamado
        </Botao>
      </Destaque>

      <div className="grid gap-4 lg:grid-cols-2">
        <ListaCurta
          titulo="Com você"
          icone={IconUser}
          tom="bg-emerald-500/12 text-emerald-500"
          consulta={meus}
          vazio="Nenhum chamado atribuído a você. 🎉"
          verTodos="/chamados?aba=meus"
          mostrarSolicitante
        />
        <ListaCurta
          titulo="Na fila"
          icone={IconInbox}
          tom="bg-amber-500/12 text-amber-500"
          consulta={fila}
          vazio="Fila vazia: ninguém esperando atendimento."
          verTodos="/chamados?aba=em_aberto"
          mostrarSolicitante
        />
      </div>
      <ListaCurta
        titulo="Chegaram por último"
        icone={IconSparkles}
        tom="bg-sky-500/12 text-sky-500"
        consulta={recentes}
        vazio="Ainda não há chamados."
        verTodos="/chamados?aba=todos"
        mostrarSolicitante
      />
    </div>
  );
}

/* ---------------- solicitante ---------------- */

function InicioSolicitante({ nome }: { nome: string }) {
  const navegar = useNavigate();
  const abertos = useChamados("em_aberto", 50);
  const encerrados = useChamados("encerrados");
  const aguardandoVoce = (c: ChamadoItem) =>
    /cliente|solicitante/i.test(c.status.nome);

  const total = abertos.data?.total ?? 0;
  const pendentes = (abertos.data?.itens ?? []).filter(aguardandoVoce).length;
  const resumo = !abertos.data
    ? "Carregando seus chamados…"
    : pendentes > 0
      ? `${plural(pendentes, "chamado está", "chamados estão")} esperando a sua resposta.`
      : total > 0
        ? `Você tem ${plural(total, "chamado em andamento", "chamados em andamento")}. Acompanhe as respostas por aqui.`
        : "Precisa de ajuda? Abra um chamado e a equipe certa recebe na hora.";

  return (
    <div className="flex flex-col gap-6">
      <Destaque titulo={`${saudacao()}, ${nome}`} resumo={resumo}>
        <Botao
          type="button"
          icone={<IconPlus size={16} />}
          onClick={() =>
            navegar("/chamados/novo", { state: { voltarPara: "/" } })
          }
          className="h-11"
        >
          Criar chamado
        </Botao>
      </Destaque>

      {pendentes > 0 && (
        <ListaCurta
          titulo="Esperando sua resposta"
          icone={IconMessageCircleQuestion}
          tom="bg-amber-500/12 text-amber-500"
          consulta={abertos}
          filtro={aguardandoVoce}
          vazio=""
          verTodos="/chamados"
          mostrarSolicitante={false}
        />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <ListaCurta
          titulo="Em andamento"
          icone={IconSparkles}
          tom="bg-sky-500/12 text-sky-500"
          consulta={abertos}
          vazio="Nenhum chamado em andamento."
          verTodos="/chamados"
          mostrarSolicitante={false}
        />
        <ListaCurta
          titulo="Finalizados"
          icone={IconCircleCheck}
          tom="bg-emerald-500/12 text-emerald-500"
          consulta={encerrados}
          vazio="Nenhum chamado finalizado ainda."
          verTodos="/chamados?aba=encerrados"
          mostrarSolicitante={false}
        />
      </div>
    </div>
  );
}

export function Inicio() {
  const { usuario, ehOperador } = useUsuario();
  const nome = usuario?.nome.split(" ")[0] ?? "";
  return (
    // sem a moldura <Pagina>: o título fica dentro do destaque; a entrada em cascata é a mesma
    <motion.div variants={cascata} initial="oculto" animate="visivel">
      {ehOperador ? (
        <InicioOperador nome={nome} />
      ) : (
        <InicioSolicitante nome={nome} />
      )}
    </motion.div>
  );
}
