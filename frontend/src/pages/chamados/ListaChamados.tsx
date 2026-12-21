import {
  IconChevronLeft,
  IconChevronRight,
  IconConfetti,
  IconFilterOff,
  IconMessage2,
  IconPaperclip,
  IconRefresh,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";

import { api } from "@/api/client";
import { useCadastroAtivo, usePrioridades, useStatus, useTags } from "@/api/opcoes";
import type { Aba, ChamadoItem, Contadores, FiltrosLista, PaginaChamados, VisaoSalva } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { CriarChamado } from "@/pages/chamados/NovoChamado";
import { SeloSla } from "@/pages/chamados/sla";
import { normalizar, useVisoes, VisoesSalvas } from "@/pages/chamados/VisoesSalvas";
import { Codigo, SeloPrioridade, SeloStatus, SeloTag } from "@/pages/chamados/visual";
import { Abas } from "@/ui/Abas";
import { BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { formatarDataHora, tempoRelativo } from "@/ui/formato";
import { useValorAtrasado } from "@/ui/hooks";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA_VIVA } from "@/ui/movimento";
import { Selecao } from "@/ui/Selecao";

const TAMANHO = 30;

/** Filtros numéricos que ficam no endereço (operador/solicitante só chegam por visão salva). */
const FILTROS_ID = ["status_id", "grupo_id", "prioridade_id", "operador_id", "solicitante_id"] as const;
const TODAS_ABAS: Aba[] = ["em_aberto", "meus", "na_fila", "nao_categorizados", "encerrados", "todos"];

const ABAS_OPERADOR: {
  valor: Aba;
  rotulo: string;
  contador?: keyof Contadores;
}[] = [
  { valor: "meus", rotulo: "Meus chamados", contador: "meus" },
  { valor: "todos", rotulo: "Todos" },
  { valor: "em_aberto", rotulo: "Em aberto", contador: "em_aberto" },
  {
    valor: "nao_categorizados",
    rotulo: "Não categorizados",
    contador: "nao_categorizados",
  },
  { valor: "encerrados", rotulo: "Encerrados" },
];

const ABAS_SOLICITANTE: typeof ABAS_OPERADOR = [
  { valor: "em_aberto", rotulo: "Em aberto", contador: "em_aberto" },
  { valor: "encerrados", rotulo: "Encerrados" },
  { valor: "todos", rotulo: "Todos" },
];

const MENSAGEM_VAZIA: Record<Aba, string> = {
  em_aberto: "Parabéns, você não tem chamados por aqui.",
  meus: "Nenhum chamado atribuído a você agora.",
  na_fila: "A fila está vazia. Ninguém esperando atendimento.",
  nao_categorizados: "Todos os chamados abertos estão categorizados.",
  encerrados: "Nenhum chamado encerrado ainda.",
  todos: "Nenhum chamado registrado.",
};

function EsqueletoTabela() {
  return (
    <div
      className="flex flex-col divide-y divide-borda"
      aria-busy="true"
      aria-label="Carregando"
    >
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="esqueleto h-4 w-24" />
          <div className="flex flex-1 flex-col gap-2">
            <div
              className="esqueleto h-4"
              style={{ width: `${70 - i * 6}%` }}
            />
            <div className="esqueleto h-3 w-40" />
          </div>
          <div className="esqueleto hidden h-5 w-28 rounded-full md:block" />
          <div className="esqueleto hidden h-4 w-20 lg:block" />
        </div>
      ))}
    </div>
  );
}

function Linha({
  c,
  i,
  ehOperador,
}: {
  c: ChamadoItem;
  i: number;
  ehOperador: boolean;
}) {
  const navegar = useNavigate();
  return (
    <motion.tr
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: {
          duration: DURACAO.entrada,
          ease: EASE_SAIDA,
          delay: Math.min(i, 12) * 0.025,
        },
      }}
      exit={{
        opacity: 0,
        transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
      }}
      onClick={(e) => {
        // a linha toda leva ao chamado (o link do assunto é o alvo acessível)
        if (!(e.target as HTMLElement).closest("a"))
          navegar(`/chamados/${c.id}`);
      }}
      className="group cursor-pointer border-b border-borda transition-colors last:border-0 hover:bg-superficie-2/60"
    >
      <td className="py-3.5 pr-3 pl-5 align-top whitespace-nowrap">
        <Codigo codigo={c.codigo} className="block" />
        <span
          className="mt-1 block text-[11px] text-suave/80"
          title={formatarDataHora(c.criado_em)}
        >
          {tempoRelativo(c.criado_em)}
        </span>
      </td>
      <td className="max-w-0 py-3.5 pr-4 align-top">
        <Link
          to={`/chamados/${c.id}`}
          className="block truncate font-medium transition-colors group-hover:text-marca-600 dark:group-hover:text-marca-300"
        >
          {c.assunto}
        </Link>
        {c.tags.length > 0 && (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {c.tags.map((t) => (
              <SeloTag key={t.id} tag={t} />
            ))}
          </span>
        )}
        <span className="mt-1 block truncate text-xs text-suave">
          {c.solicitante.nome}
          {c.unidade && (
            <>
              {" "}
              · {c.unidade.codigo} {c.unidade.nome}
            </>
          )}
        </span>
      </td>
      <td className="hidden py-3.5 pr-4 align-top sm:table-cell">
        <SeloStatus status={c.status} />
        {c.sla_resumo && (
          <SeloSla resumo={c.sla_resumo} className="mt-1.5 flex w-fit" />
        )}
      </td>
      <td className="hidden py-3.5 pr-4 align-top md:table-cell">
        <SeloPrioridade prioridade={c.prioridade} />
      </td>
      {ehOperador && (
        <td className="hidden max-w-44 py-3.5 pr-4 align-top text-xs lg:table-cell">
          {c.operador ? (
            <span className="block truncate font-medium">
              {c.operador.nome}
            </span>
          ) : (
            <span className="block text-amber-600 dark:text-amber-400">
              Na fila
            </span>
          )}
          <span className="mt-1 block truncate text-suave">
            {c.grupo?.nome ?? "Sem grupo"}
          </span>
        </td>
      )}
      <td
        className="hidden py-3.5 pr-4 align-top text-xs whitespace-nowrap text-suave xl:table-cell"
        title={formatarDataHora(c.atualizado_em)}
      >
        {tempoRelativo(c.atualizado_em)}
      </td>
      <td className="py-3.5 pr-5 align-top">
        <span className="flex items-center justify-end gap-3 text-xs text-suave">
          <span
            className="flex items-center gap-1"
            title={`${c.total_interacoes} interações`}
          >
            <IconMessage2 size={14} />
            {c.total_interacoes}
          </span>
          <span
            className={cn(
              "flex items-center gap-1",
              c.total_anexos === 0 && "opacity-40",
            )}
            title={`${c.total_anexos} anexos`}
          >
            <IconPaperclip size={14} />
            {c.total_anexos}
          </span>
        </span>
      </td>
    </motion.tr>
  );
}

export function ListaChamados() {
  const { ehOperador } = useUsuario();
  const [params, setParams] = useSearchParams();
  const campoBusca = useRef<HTMLInputElement>(null);

  // "Criar Chamado" abre por cima da lista; o endereço /chamados/novo leva direto à janela
  const local = useLocation();
  const irPara = useNavigate();
  const criando = local.pathname.replace(/\/$/, "").endsWith("/chamados/novo");
  // aberto pelo Início: fechar volta para o Início
  const voltarPara = (local.state as { voltarPara?: string } | null)
    ?.voltarPara;
  const fecharCriacao = () =>
    irPara(
      voltarPara
        ? { pathname: voltarPara }
        : { pathname: "/chamados", search: local.search },
      { replace: true },
    );

  const abas = ehOperador ? ABAS_OPERADOR : ABAS_SOLICITANTE;
  const abaUrl = params.get("aba") as Aba | null;
  const abaPadrao = abas[0].valor; // a primeira aba abre sem ?aba= na URL
  // além das abas da tela, o operador aceita as que vêm de uma visão salva (ex.: "na fila")
  const abasValidas = ehOperador ? TODAS_ABAS : abas.map((a) => a.valor);
  const aba: Aba = abaUrl && abasValidas.includes(abaUrl) ? abaUrl : abaPadrao;
  const pagina = Math.max(1, Number(params.get("pagina")) || 1);
  const filtros = {
    status_id: params.get("status_id") ?? "",
    grupo_id: params.get("grupo_id") ?? "",
    prioridade_id: params.get("prioridade_id") ?? "",
    operador_id: params.get("operador_id") ?? "",
    solicitante_id: params.get("solicitante_id") ?? "",
  };
  const tagsFiltro = ehOperador
    ? (params.get("tags") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0)
    : [];
  const buscaUrl = params.get("busca") ?? "";
  const [busca, setBusca] = useState(buscaUrl);
  const buscaAtrasada = useValorAtrasado(busca, 300);

  // filtros da tela no formato da API (o que uma visão salva guarda)
  const filtrosAtuais: FiltrosLista = { aba };
  for (const k of FILTROS_ID) if (filtros[k]) filtrosAtuais[k] = Number(filtros[k]);
  if (tagsFiltro.length) filtrosAtuais.tag_id = tagsFiltro;
  if (buscaUrl.trim()) filtrosAtuais.busca = buscaUrl.trim();

  // visão aberta: se os filtros da tela ainda são os dela, a lista vem por ?visao=<id>
  const visaoId = Number(params.get("visao")) || null;
  const visoes = useVisoes();
  const visao = visoes.data?.find((v) => v.id === visaoId) ?? null;
  const usarVisao = visao !== null && normalizar(visao.filtros) === normalizar(filtrosAtuais);

  /** Abre uma visão: os filtros dela vão para a tela e o endereço. null = sai da visão. */
  function abrirVisao(v: VisaoSalva | null) {
    if (!v) {
      definir({ visao: null }, false);
      return;
    }
    const f = v.filtros;
    const p = new URLSearchParams({ visao: String(v.id) });
    const abaVisao = f.aba ?? "em_aberto";
    if (abaVisao !== abaPadrao) p.set("aba", abaVisao);
    for (const k of FILTROS_ID) if (f[k]) p.set(k, String(f[k]));
    if (f.tag_id?.length) p.set("tags", f.tag_id.join(","));
    if (f.busca) p.set("busca", f.busca);
    setBusca(f.busca ?? "");
    setParams(p, { replace: true });
  }

  /** Muda parâmetros da URL (filtros ficam no endereço: dá para compartilhar o link). */
  function definir(novos: Record<string, string | null>, voltarPagina1 = true) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(novos)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    if (voltarPagina1) p.delete("pagina");
    setParams(p, { replace: true });
  }

  useEffect(() => {
    if (buscaUrl !== buscaAtrasada) definir({ busca: buscaAtrasada || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaAtrasada]);

  // "/" vai para a busca
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement;
      if (
        e.key === "/" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName)
      ) {
        e.preventDefault();
        campoBusca.current?.focus();
      }
    }
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);

  const contadores = useQuery({
    queryKey: ["chamados", "contadores"],
    queryFn: () => api<Contadores>("/chamados/contadores"),
    refetchInterval: 30_000,
  });
  const lista = useQuery({
    queryKey: ["chamados", "lista", usarVisao ? { visao: visaoId } : filtrosAtuais, pagina],
    queryFn: () =>
      api<PaginaChamados>("/chamados", {
        params: usarVisao
          ? { visao: visaoId, pagina, tamanho: TAMANHO }
          : {
              aba,
              pagina,
              tamanho: TAMANHO,
              busca: buscaUrl,
              ...filtros,
              tag_id: tagsFiltro,
            },
      }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  const status = useStatus();
  const grupos = useCadastroAtivo("grupos", ehOperador);
  const prioridades = usePrioridades();
  const tags = useTags(ehOperador);
  const nomeTag = new Map((tags.data ?? []).map((t) => [t.id, t]));

  const temFiltro = Boolean(
    FILTROS_ID.some((k) => filtros[k]) || tagsFiltro.length || busca,
  );
  const definirTags = (lista: number[]) =>
    definir({ tags: lista.length ? lista.join(",") : null });
  const dados = lista.data;
  const ultimaPagina = dados
    ? Math.max(1, Math.ceil(dados.total / TAMANHO))
    : 1;

  return (
    <Pagina
      titulo={ehOperador ? "Chamados" : "Meus chamados"}
      descricao={
        ehOperador
          ? "Clique num chamado para atender. Os filtros ficam no endereço da página."
          : "Acompanhe seus pedidos e responda ao atendimento."
      }
      acoes={
        <VisoesSalvas
          visaoId={visaoId}
          filtrosAtuais={filtrosAtuais}
          aoAbrir={abrirVisao}
        />
      }
    >
      <Bloco>
        <Abas
          rotulo="Visões da lista"
          valor={aba}
          aoMudar={(v) => definir({ aba: v === abaPadrao ? null : v })}
          abas={abas.map((a) => ({
            valor: a.valor,
            rotulo: a.rotulo,
            total:
              a.contador && contadores.data
                ? (contadores.data[a.contador] as number)
                : undefined,
          }))}
        />
      </Bloco>

      <Bloco className="flex flex-wrap items-end gap-3">
        <Campo
          ref={campoBusca}
          aria-label="Buscar chamados"
          placeholder="Código, assunto ou solicitante"
          icone={<IconSearch size={16} />}
          value={busca}
          onChange={(e) => setBusca(e.currentTarget.value)}
          className="w-full sm:w-80"
          direita={
            busca ? (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setBusca("")}
                className="rounded-md p-0.5 text-suave hover:text-texto"
              >
                <IconX size={14} />
              </button>
            ) : (
              <kbd className="rounded-md border border-borda px-1.5 text-[10px] text-suave">
                /
              </kbd>
            )
          }
        />
        <Selecao
          aria-label="Filtrar por status"
          className="w-44"
          vazio="Todos os status"
          value={filtros.status_id}
          onChange={(e) => definir({ status_id: e.currentTarget.value })}
          opcoes={(status.data ?? []).map((s) => ({
            valor: s.id,
            rotulo: s.nome,
          }))}
        />
        <Selecao
          aria-label="Filtrar por prioridade"
          className="w-40"
          vazio="Toda prioridade"
          value={filtros.prioridade_id}
          onChange={(e) => definir({ prioridade_id: e.currentTarget.value })}
          opcoes={(prioridades.data ?? []).map((p) => ({
            valor: p.id,
            rotulo: p.nome,
          }))}
        />
        {ehOperador && (tags.data?.length ?? 0) > 0 && (
          <Selecao
            aria-label="Filtrar por tag"
            className="w-40"
            vazio={tagsFiltro.length ? "+ Outra tag" : "Qualquer tag"}
            value=""
            onChange={(e) => {
              const id = Number(e.currentTarget.value);
              if (id) definirTags([...tagsFiltro, id]);
            }}
            opcoes={(tags.data ?? [])
              .filter((t) => !tagsFiltro.includes(t.id))
              .map((t) => ({ valor: t.id, rotulo: t.nome }))}
          />
        )}
        {ehOperador && (
          <Selecao
            aria-label="Filtrar por grupo"
            className="w-44"
            vazio="Todos os grupos"
            value={filtros.grupo_id}
            onChange={(e) => definir({ grupo_id: e.currentTarget.value })}
            opcoes={(grupos.data ?? []).map((g) => ({
              valor: g.id,
              rotulo: g.nome,
            }))}
          />
        )}
        <AnimatePresence>
          {temFiltro && (
            <motion.button
              type="button"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={MOLA_VIVA}
              onClick={() => {
                setBusca("");
                definir({
                  status_id: null,
                  grupo_id: null,
                  prioridade_id: null,
                  operador_id: null,
                  solicitante_id: null,
                  tags: null,
                  busca: null,
                });
              }}
              className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs text-suave hover:bg-superficie-2 hover:text-texto"
            >
              <IconFilterOff size={15} /> Limpar filtros
            </motion.button>
          )}
        </AnimatePresence>
        <div className="ml-auto flex items-center gap-2 text-xs text-suave">
          {dados && (
            <span aria-live="polite">
              {dados.total === 0
                ? "0"
                : `${(pagina - 1) * TAMANHO + 1}–${Math.min(pagina * TAMANHO, dados.total)}`}{" "}
              de {dados.total}
            </span>
          )}
          <BotaoIcone
            rotulo="Atualizar lista"
            onClick={() => {
              lista.refetch();
              contadores.refetch();
            }}
          >
            <motion.span
              animate={lista.isFetching ? { rotate: 360 } : { rotate: 0 }}
              transition={
                lista.isFetching
                  ? { duration: 0.8, repeat: Infinity, ease: "linear" }
                  : { duration: 0 }
              }
            >
              <IconRefresh size={17} />
            </motion.span>
          </BotaoIcone>
        </div>
      </Bloco>

      {tagsFiltro.length > 0 && (
        <Bloco className="-mt-3 flex flex-wrap items-center gap-1.5 text-xs text-suave">
          <span>Com as tags:</span>
          {tagsFiltro.map((id) => {
            const t = nomeTag.get(id) ?? { id, nome: `#${id}`, cor: null };
            return (
              <SeloTag key={id} tag={t} className="py-1 pr-0.5 text-xs text-texto">
                <button
                  type="button"
                  aria-label={`Tirar a tag ${t.nome} do filtro`}
                  onClick={() => definirTags(tagsFiltro.filter((x) => x !== id))}
                  className="rounded p-0.5 text-suave hover:bg-superficie hover:text-texto"
                >
                  <IconX size={12} />
                </button>
              </SeloTag>
            );
          })}
        </Bloco>
      )}

      <Bloco>
        {lista.error ? (
          <ErroCarregar erro={lista.error} />
        ) : (
          <Cartao className="overflow-hidden">
            {lista.isPending ? (
              <EsqueletoTabela />
            ) : dados!.itens.length === 0 ? (
              <motion.div
                key={`vazio-${aba}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-center gap-3 px-6 py-16 text-center"
              >
                <motion.span
                  initial={{ scale: 0.5, rotate: -20 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ ...MOLA_VIVA, delay: 0.1 }}
                  className="flex size-14 items-center justify-center rounded-2xl bg-marca-500/12 text-marca-400"
                >
                  {temFiltro ? (
                    <IconFilterOff size={26} />
                  ) : (
                    <IconConfetti size={26} />
                  )}
                </motion.span>
                <p className="font-medium">
                  {temFiltro || usarVisao
                    ? "Nenhum chamado com esses filtros"
                    : MENSAGEM_VAZIA[aba]}
                </p>
              </motion.div>
            ) : (
              <table
                className={cn(
                  "w-full text-sm transition-opacity",
                  lista.isPlaceholderData && "opacity-60",
                )}
              >
                <thead>
                  <tr className="border-b border-borda text-left text-xs text-suave">
                    <th className="w-32 py-3 pr-3 pl-5 font-medium">Código</th>
                    <th className="w-full py-3 pr-4 font-medium">Assunto</th>
                    <th className="hidden w-48 py-3 pr-4 font-medium sm:table-cell">
                      {ehOperador ? "Status e SLA" : "Status"}
                    </th>
                    <th className="hidden w-32 py-3 pr-4 font-medium md:table-cell">
                      Prioridade
                    </th>
                    {ehOperador && (
                      <th className="hidden w-44 py-3 pr-4 font-medium lg:table-cell">
                        Distribuição
                      </th>
                    )}
                    <th className="hidden w-28 py-3 pr-4 font-medium whitespace-nowrap xl:table-cell">
                      Alterado
                    </th>
                    <th className="w-24 py-3 pr-5 text-right font-medium">
                      <span className="sr-only">Interações e anexos</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <AnimatePresence initial={true} mode="popLayout">
                    {dados!.itens.map((c, i) => (
                      <Linha key={c.id} c={c} i={i} ehOperador={ehOperador} />
                    ))}
                  </AnimatePresence>
                </tbody>
              </table>
            )}
          </Cartao>
        )}
      </Bloco>

      {dados && ultimaPagina > 1 && (
        <Bloco className="flex items-center justify-end gap-2 text-sm">
          <BotaoIcone
            rotulo="Página anterior"
            disabled={pagina <= 1}
            onClick={() => definir({ pagina: String(pagina - 1) }, false)}
            className="disabled:opacity-30"
          >
            <IconChevronLeft size={18} />
          </BotaoIcone>
          <span className="text-suave">
            Página <strong className="text-texto">{pagina}</strong> de{" "}
            {ultimaPagina}
          </span>
          <BotaoIcone
            rotulo="Próxima página"
            disabled={pagina >= ultimaPagina}
            onClick={() => definir({ pagina: String(pagina + 1) }, false)}
            className="disabled:opacity-30"
          >
            <IconChevronRight size={18} />
          </BotaoIcone>
        </Bloco>
      )}

      <CriarChamado aberto={criando} aoFechar={fecharCriacao} />
    </Pagina>
  );
}
