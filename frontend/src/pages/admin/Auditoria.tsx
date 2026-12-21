/**
 * Auditoria (só administrador, só leitura): quem alterou cadastros, SLA e acessos, quando,
 * o quê, e o antes/depois de cada registro. Filtros por área, tabela, usuário, ação e período.
 */
import { IconChevronDown, IconChevronLeft, IconChevronRight, IconFilterOff, IconHistory } from "@tabler/icons-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useState } from "react";

import { api } from "@/api/client";
import { useUsuarios } from "@/api/opcoes";
import type { AcaoAuditoria, AreaAuditoria, ItemAuditoria, PaginaAuditoria } from "@/api/tipos";
import { EsqueletoLista, ListaVazia } from "@/components/Estados";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { BotaoIcone } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { Segmentado, Selo } from "@/ui/Controles";
import { formatarDataHora } from "@/ui/formato";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA } from "@/ui/movimento";
import { Entrada, Selecao } from "@/ui/Selecao";

const TAMANHO = 50;

const NOME_AREA: Record<AreaAuditoria, string> = { CADASTROS: "Cadastros", SLA: "SLA", ACESSOS: "Acessos" };
const ACAO: Record<AcaoAuditoria, { texto: string; cor: "verde" | "marca" | "amarelo" }> = {
  CRIAR: { texto: "Criou", cor: "verde" },
  ALTERAR: { texto: "Alterou", cor: "marca" },
  APAGAR: { texto: "Apagou", cor: "amarelo" },
};
const ORIGEM: Record<ItemAuditoria["origem"], string> = { USUARIO: "pela tela", TOKEN: "por token de API", SISTEMA: "automático" };

/** "2026-12-14" (dia local) -> ISO do início desse dia. */
const inicioDoDia = (data: string) => new Date(`${data}T00:00:00`).toISOString();
function inicioDoDiaSeguinte(data: string) {
  const d = new Date(`${data}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toISOString();
}

function valorTexto(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Tabela antes/depois: no ALTERAR, destaca só os campos que mudaram. */
function AntesDepois({ item }: { item: ItemAuditoria }) {
  const antes = item.antes ?? {};
  const depois = item.depois ?? {};
  const campos = [...new Set([...Object.keys(antes), ...Object.keys(depois)])];
  if (campos.length === 0) return <p className="text-sm text-suave">Sem detalhes registrados.</p>;
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-left text-suave">
          <th className="py-1.5 pr-4 font-medium">Campo</th>
          {item.antes && <th className="py-1.5 pr-4 font-medium">Antes</th>}
          {item.depois && <th className="py-1.5 font-medium">Depois</th>}
        </tr>
      </thead>
      <tbody className="font-mono">
        {campos.map((c) => {
          const mudou = item.antes && item.depois && valorTexto(antes[c]) !== valorTexto(depois[c]);
          return (
            <tr key={c} className={cn("border-t border-borda align-top", mudou && "bg-marca-500/6")}>
              <td className="py-1.5 pr-4 font-sans text-suave">
                {c}
                {mudou && <span className="sr-only"> (mudou)</span>}
              </td>
              {item.antes && <td className={cn("py-1.5 pr-4 break-all", mudou && "text-rose-600 line-through decoration-rose-500/40 dark:text-rose-300")}>{valorTexto(antes[c])}</td>}
              {item.depois && <td className={cn("py-1.5 break-all", mudou && "font-semibold text-emerald-700 dark:text-emerald-300")}>{valorTexto(depois[c])}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Auditoria() {
  const [area, setArea] = useState<AreaAuditoria | "todas">("todas");
  const [entidade, setEntidade] = useState("");
  const [usuarioId, setUsuarioId] = useState("");
  const [acao, setAcao] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [pagina, setPagina] = useState(1);
  const [aberto, setAberto] = useState<number | null>(null);

  const entidades = useQuery({
    queryKey: ["auditoria", "entidades"],
    queryFn: () => api<Record<string, string[]>>("/auditoria/entidades"),
    staleTime: Infinity,
  });
  const usuarios = useUsuarios();

  const filtros = {
    area: area === "todas" ? undefined : area,
    entidade: entidade || undefined,
    usuario_id: usuarioId || undefined,
    acao: acao || undefined,
    de: de ? inicioDoDia(de) : undefined,
    ate: ate ? inicioDoDiaSeguinte(ate) : undefined,
  };
  const consulta = useQuery({
    queryKey: ["auditoria", filtros, pagina],
    queryFn: () => api<PaginaAuditoria>("/auditoria", { params: { ...filtros, pagina, tamanho: TAMANHO } }),
    placeholderData: keepPreviousData,
  });

  /** Todo filtro novo volta para a página 1. */
  function mudar<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setPagina(1);
      setAberto(null);
    };
  }

  const opcoesEntidade = Object.entries(entidades.data ?? {})
    .filter(([a]) => area === "todas" || a === area)
    .flatMap(([, tabelas]) => tabelas)
    .map((t) => ({ valor: t, rotulo: t }));
  const temFiltro = Boolean(area !== "todas" || entidade || usuarioId || acao || de || ate);
  const dados = consulta.data;
  const ultimaPagina = dados ? Math.max(1, Math.ceil(dados.total / TAMANHO)) : 1;
  const periodoInvalido = Boolean(de && ate && ate < de);

  return (
    <Pagina titulo="Auditoria" descricao="Quem alterou cadastros, SLA e acessos, e o que mudou. Clique numa linha para ver o antes e o depois.">
      <Bloco className="flex flex-col gap-3">
        <Segmentado
          rotulo="Área"
          valor={area}
          aoMudar={mudar((v: AreaAuditoria | "todas") => {
            setArea(v);
            setEntidade("");
          })}
          opcoes={[
            { valor: "todas", rotulo: "Todas" },
            { valor: "CADASTROS", rotulo: "Cadastros" },
            { valor: "SLA", rotulo: "SLA" },
            { valor: "ACESSOS", rotulo: "Acessos" },
          ]}
        />
        <div className="flex flex-wrap items-end gap-3">
          <Selecao
            rotulo="Tabela"
            className="w-full sm:w-48"
            vazio="Todas"
            value={entidade}
            onChange={(e) => mudar(setEntidade)(e.currentTarget.value)}
            opcoes={opcoesEntidade}
          />
          <Selecao
            rotulo="Quem"
            className="w-full sm:w-56"
            vazio="Qualquer pessoa"
            value={usuarioId}
            onChange={(e) => mudar(setUsuarioId)(e.currentTarget.value)}
            opcoes={(usuarios.data ?? []).filter((u) => u.perfil !== "S").map((u) => ({ valor: u.id, rotulo: u.nome }))}
          />
          <Selecao
            rotulo="Ação"
            className="w-full sm:w-36"
            vazio="Todas"
            value={acao}
            onChange={(e) => mudar(setAcao)(e.currentTarget.value)}
            opcoes={(Object.keys(ACAO) as AcaoAuditoria[]).map((a) => ({ valor: a, rotulo: ACAO[a].texto }))}
          />
          <Entrada rotulo="De" type="date" className="w-full sm:w-40" value={de} onChange={(e) => mudar(setDe)(e.currentTarget.value)} />
          <Entrada rotulo="Até" type="date" className="w-full sm:w-40" value={ate} min={de || undefined} onChange={(e) => mudar(setAte)(e.currentTarget.value)} />
          <AnimatePresence>
            {temFiltro && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                onClick={() => {
                  setArea("todas");
                  setEntidade("");
                  setUsuarioId("");
                  setAcao("");
                  setDe("");
                  setAte("");
                  setPagina(1);
                }}
                className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs text-suave hover:bg-superficie-2 hover:text-texto"
              >
                <IconFilterOff size={15} /> Limpar filtros
              </motion.button>
            )}
          </AnimatePresence>
          {dados && (
            <span className="ml-auto text-xs text-suave" aria-live="polite">
              {dados.total} {dados.total === 1 ? "registro" : "registros"}
            </span>
          )}
        </div>
        {periodoInvalido && <p className="text-xs text-rose-500">A data final é anterior à inicial.</p>}
      </Bloco>

      <Bloco>
        {consulta.error ? (
          <ErroCarregar erro={consulta.error} />
        ) : (
          <Cartao className="overflow-x-auto">
            {consulta.isPending ? (
              <EsqueletoLista linhas={6} />
            ) : dados!.itens.length === 0 ? (
              <ListaVazia icone={temFiltro ? IconFilterOff : IconHistory} titulo={temFiltro ? "Nada com esses filtros" : "Nenhuma alteração registrada ainda"} />
            ) : (
              <table className={cn("w-full text-sm transition-opacity", consulta.isPlaceholderData && "opacity-60")}>
                <thead>
                  <tr className="border-b border-borda text-left text-xs text-suave">
                    <th className="px-5 py-3 font-medium">Quando</th>
                    <th className="px-5 py-3 font-medium">Quem</th>
                    <th className="px-5 py-3 font-medium">O quê</th>
                    <th className="w-10 px-3 py-3">
                      <span className="sr-only">Detalhes</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {dados!.itens.map((item) => {
                    const expandido = aberto === item.id;
                    return (
                      <Fragment key={item.id}>
                        <tr
                          onClick={() => setAberto(expandido ? null : item.id)}
                          className={cn("cursor-pointer border-b border-borda align-top hover:bg-superficie-2/60", expandido && "bg-superficie-2/60")}
                        >
                          <td className="px-5 py-3 whitespace-nowrap text-suave">{formatarDataHora(item.criado_em)}</td>
                          <td className="px-5 py-3">
                            <span className="block font-medium">{item.usuario?.nome ?? "Sistema"}</span>
                            <span className="block text-xs text-suave">{ORIGEM[item.origem]}</span>
                          </td>
                          <td className="px-5 py-3">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <Selo cor={ACAO[item.acao].cor}>{ACAO[item.acao].texto}</Selo>
                              <span className="font-medium">{item.rotulo ?? `#${item.registro_id}`}</span>
                            </span>
                            <span className="mt-0.5 block text-xs text-suave">
                              {NOME_AREA[item.area]} · <span className="font-mono">{item.entidade}</span> #{item.registro_id}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <BotaoIcone
                              rotulo={expandido ? "Esconder antes e depois" : "Ver antes e depois"}
                              aria-expanded={expandido}
                              onClick={(e) => {
                                e.stopPropagation();
                                setAberto(expandido ? null : item.id);
                              }}
                              className="size-8"
                            >
                              <IconChevronDown size={16} className={cn("transition-transform", expandido && "rotate-180")} />
                            </BotaoIcone>
                          </td>
                        </tr>
                        <AnimatePresence initial={false}>
                          {expandido && (
                            <tr className="border-b border-borda bg-superficie-2/40">
                              <td colSpan={4} className="p-0">
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: "auto", opacity: 1, transition: { duration: DURACAO.base, ease: EASE_SAIDA } }}
                                  exit={{ height: 0, opacity: 0, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
                                  className="overflow-hidden"
                                >
                                  <div className="px-5 py-4">
                                    <AntesDepois item={item} />
                                  </div>
                                </motion.div>
                              </td>
                            </tr>
                          )}
                        </AnimatePresence>
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Cartao>
        )}
      </Bloco>

      {dados && ultimaPagina > 1 && (
        <Bloco className="flex items-center justify-end gap-2 text-sm">
          <BotaoIcone rotulo="Página anterior" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)} className="disabled:opacity-30">
            <IconChevronLeft size={18} />
          </BotaoIcone>
          <span className="text-suave">
            Página <strong className="text-texto">{pagina}</strong> de {ultimaPagina}
          </span>
          <BotaoIcone rotulo="Próxima página" disabled={pagina >= ultimaPagina} onClick={() => setPagina(pagina + 1)} className="disabled:opacity-30">
            <IconChevronRight size={18} />
          </BotaoIcone>
        </Bloco>
      )}
    </Pagina>
  );
}
