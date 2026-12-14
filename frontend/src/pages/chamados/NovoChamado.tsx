import {
  IconAdjustmentsHorizontal,
  IconBulb,
  IconCheck,
  IconChevronDown,
  IconPencilPlus,
  IconSearch,
  IconSend,
  IconUsersGroup,
  IconX,
} from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";

import { api, enviarArquivo } from "@/api/client";
import { useCadastroAtivo, useCatalogo, useMatriz, useSubCategorias, useUsuarios } from "@/api/opcoes";
import type { ChamadoDetalhe, ItemCatalogo } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { SeletorArquivos, useSoltarArquivos, validarArquivos } from "@/pages/chamados/Arquivos";
import { SeloPrioridade } from "@/pages/chamados/visual";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA, MOLA_VIVA } from "@/ui/movimento";
import { AreaTexto, Selecao } from "@/ui/Selecao";

const OUTRO = "outro" as const;
type Escolha = number | typeof OUTRO | null;

const NIVEIS = [
  { valor: 1, rotulo: "1 · Baixo(a)" },
  { valor: 2, rotulo: "2 · Médio(a)" },
  { valor: 3, rotulo: "3 · Alto(a)" },
];

const num = (v: string) => (v ? Number(v) : undefined);

function Passo({ n, titulo, children }: { n: number; titulo: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <span className="flex size-7 items-center justify-center rounded-full bg-marca-500/15 text-xs font-semibold text-marca-600 dark:text-marca-300">
        {n}
      </span>
      <h2 className="font-semibold">{titulo}</h2>
      {children}
    </div>
  );
}

/* ---------------- catálogo ---------------- */

function CartaoAssunto({ item, escolhido, aoEscolher }: { item: ItemCatalogo; escolhido: boolean; aoEscolher: () => void }) {
  const titulo = item.caminho.at(-1) ?? item.nome;
  const trilha = item.caminho.slice(0, -1).join(" › ");
  return (
    <motion.button
      layout
      type="button"
      role="radio"
      aria-checked={escolhido}
      onClick={aoEscolher}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: DURACAO.micro } }}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.98 }}
      transition={MOLA_VIVA}
      className={cn(
        "relative flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition-[border-color,background-color,box-shadow] duration-200",
        escolhido
          ? "border-marca-500/70 bg-marca-500/[0.07] shadow-[0_0_0_4px_rgb(109_93_252/0.12)]"
          : "border-borda bg-superficie hover:border-borda-forte",
      )}
    >
      {trilha && <span className="text-[11px] tracking-wide text-suave uppercase">{trilha}</span>}
      <span className="pr-7 text-sm font-semibold">{titulo}</span>
      <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-suave">
        <span className="inline-flex items-center gap-1">
          <IconUsersGroup size={13} /> {item.grupo.nome}
        </span>
        <SeloPrioridade prioridade={item.prioridade} />
      </span>
      <AnimatePresence>
        {escolhido && (
          <motion.span
            initial={{ scale: 0, rotate: -45 }}
            animate={{ scale: 1, rotate: 0 }}
            exit={{ scale: 0 }}
            transition={MOLA_VIVA}
            className="absolute top-3.5 right-3.5 flex size-5 items-center justify-center rounded-full bg-marca-500 text-white"
          >
            <IconCheck size={13} stroke={3} />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

function Catalogo({ escolha, aoEscolher }: { escolha: Escolha; aoEscolher: (e: Escolha) => void }) {
  const catalogo = useCatalogo();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<number | null>(null);

  const catalogos = useMemo(() => {
    const mapa = new Map<number, string>();
    for (const i of catalogo.data ?? []) for (const c of i.catalogos) mapa.set(c.id, c.nome);
    return [...mapa].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [catalogo.data]);

  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const itens = (catalogo.data ?? []).filter(
    (i) =>
      (filtro === null || i.catalogos.some((c) => c.id === filtro)) &&
      (!termo || i.nome.toLocaleLowerCase("pt-BR").includes(termo)),
  );

  if (catalogo.error) return <ErroCarregar erro={catalogo.error} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Campo
          aria-label="Buscar assunto"
          placeholder="Buscar assunto (ex.: caixa, Linx…)"
          icone={<IconSearch size={16} />}
          value={busca}
          onChange={(e) => setBusca(e.currentTarget.value)}
          className="w-full sm:w-72"
          direita={
            busca && (
              <button type="button" aria-label="Limpar busca" onClick={() => setBusca("")} className="rounded-md p-0.5 text-suave hover:text-texto">
                <IconX size={14} />
              </button>
            )
          }
        />
        {/* filtro por catálogo: a pílula desliza entre as opções */}
        <LayoutGroup id="filtro-catalogo">
          <div role="radiogroup" aria-label="Catálogo" className="flex flex-wrap gap-1">
            {[[null, "Todos"] as const, ...catalogos].map(([id, nome]) => {
              const ativo = filtro === id;
              return (
                <button
                  key={String(id)}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  onClick={() => setFiltro(id)}
                  className={cn("relative h-8 rounded-full px-3 text-xs font-medium transition-colors", ativo ? "text-white" : "text-suave hover:text-texto")}
                >
                  {ativo && <motion.span layoutId="pilula" transition={MOLA} className="absolute inset-0 rounded-full bg-marca-500" />}
                  <span className="relative">{nome}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>

      <div role="radiogroup" aria-label="Assunto" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {catalogo.isPending ? (
          [0, 1, 2].map((i) => <div key={i} className="esqueleto h-28 rounded-2xl" />)
        ) : (
          <AnimatePresence mode="popLayout" initial={false}>
            {itens.map((i) => (
              <CartaoAssunto key={i.id} item={i} escolhido={escolha === i.id} aoEscolher={() => aoEscolher(i.id)} />
            ))}
            {/* sempre há uma saída: assunto livre (o chamado chega sem grupo e a equipe classifica) */}
            <motion.button
              key="outro"
              layout
              type="button"
              role="radio"
              aria-checked={escolha === OUTRO}
              onClick={() => aoEscolher(OUTRO)}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={MOLA_VIVA}
              className={cn(
                "flex min-h-28 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed p-4 text-center text-sm transition-colors",
                escolha === OUTRO ? "border-marca-500/70 bg-marca-500/[0.07] text-texto" : "border-borda-forte text-suave hover:text-texto",
              )}
            >
              <IconPencilPlus size={20} />
              <span className="font-medium">Não encontrei meu assunto</span>
              <span className="text-xs">Descreva com suas palavras</span>
            </motion.button>
          </AnimatePresence>
        )}
      </div>
      {!catalogo.isPending && itens.length === 0 && (
        <p className="text-sm text-suave">Nenhum assunto com esse filtro. Use “Não encontrei meu assunto”.</p>
      )}
    </div>
  );
}

/* ---------------- tela ---------------- */

export function NovoChamado() {
  const { usuario, ehOperador } = useUsuario();
  const avisar = useAvisos();
  const navegar = useNavigate();
  const queryClient = useQueryClient();
  const detalhes = useRef<HTMLDivElement>(null);

  const [escolha, setEscolha] = useState<Escolha>(null);
  const [assuntoLivre, setAssuntoLivre] = useState("");
  const [descricao, setDescricao] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  // só operador
  const [solicitanteId, setSolicitanteId] = useState("");
  const [canalId, setCanalId] = useState("");
  const [impacto, setImpacto] = useState("");
  const [urgencia, setUrgencia] = useState("");
  const [manual, setManual] = useState(false);
  const [classe, setClasse] = useState({ grupo: "", ocorrencia: "", categoria: "", sub: "", tipo: "" });

  const catalogo = useCatalogo();
  const matriz = useMatriz();
  const usuarios = useUsuarios(ehOperador);
  const canais = useCadastroAtivo("canais", ehOperador);
  const grupos = useCadastroAtivo("grupos", ehOperador && manual);
  const ocorrencias = useCadastroAtivo("tipos-ocorrencia", ehOperador && manual);
  const categorias = useCadastroAtivo("categorias", ehOperador && manual);
  const tipos = useCadastroAtivo("tipos", ehOperador && manual);
  const subs = useSubCategorias(classe.categoria ? Number(classe.categoria) : null);

  const item = typeof escolha === "number" ? catalogo.data?.find((i) => i.id === escolha) : undefined;
  const escolheu = escolha !== null;

  // prévia: informado pelo operador > catálogo > baixa
  const imp = Number(impacto) || item?.impacto || 1;
  const urg = Number(urgencia) || item?.urgencia || 1;
  const prioridade = matriz.data?.find((m) => m.impacto === imp && m.urgencia === urg)?.prioridade;
  const grupoDestino = (manual && grupos.data?.find((g) => String(g.id) === classe.grupo)?.nome) || item?.grupo.nome;

  const soltar = useSoltarArquivos((lista) => setArquivos((a) => [...a, ...validarArquivos(lista, avisar)]));

  function escolher(e: Escolha) {
    setEscolha(e);
    // leva o olho para o próximo passo
    setTimeout(() => detalhes.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
  }

  const abrir = useMutation({
    mutationFn: async () => {
      const corpo = {
        auto_categoria_id: item?.id,
        assunto: escolha === OUTRO ? assuntoLivre.trim() : undefined,
        descricao: descricao.trim(),
        ...(ehOperador && {
          solicitante_id: num(solicitanteId),
          canal_id: num(canalId),
          impacto: num(impacto),
          urgencia: num(urgencia),
          ...(manual && {
            grupo_id: num(classe.grupo),
            tipo_ocorrencia_id: num(classe.ocorrencia),
            categoria_id: num(classe.categoria),
            sub_categoria_id: num(classe.sub),
            tipo_id: num(classe.tipo),
          }),
        }),
      };
      const chamado = await api<ChamadoDetalhe>("/chamados", { metodo: "POST", corpo });
      const falhas: string[] = [];
      for (const a of arquivos) {
        try {
          await enviarArquivo(`/chamados/${chamado.id}/anexos`, a);
        } catch (e) {
          falhas.push(`${a.name}: ${(e as Error).message}`);
        }
      }
      return { chamado, falhas };
    },
    onSuccess: async ({ chamado, falhas }) => {
      await queryClient.invalidateQueries({ queryKey: ["chamados"] });
      avisar({ tipo: "sucesso", titulo: `Chamado #${chamado.codigo} aberto`, mensagem: "Você acompanha as respostas por aqui." });
      if (falhas.length) avisar({ tipo: "erro", titulo: "Alguns anexos não foram enviados", mensagem: falhas.join(" · ") });
      navegar(`/chamados/${chamado.id}`);
    },
    onError: (e) => avisar({ tipo: "erro", titulo: "Não foi possível abrir o chamado", mensagem: e.message }),
  });

  const pronto = escolheu && descricao.trim().length > 0 && (escolha !== OUTRO || assuntoLivre.trim().length > 0);

  function enviar(e?: FormEvent) {
    e?.preventDefault();
    if (pronto && !abrir.isPending) abrir.mutate();
  }

  return (
    <Pagina
      titulo="Abrir chamado"
      descricao={ehOperador ? "Registre um atendimento, inclusive em nome de outra pessoa." : "Conte o que precisa. A equipe certa recebe o pedido na hora."}
    >
      <form onSubmit={enviar} onKeyDown={(e: KeyboardEvent) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && enviar()} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-8">
          <Bloco>
            <Passo n={1} titulo="Sobre o que é?" />
            <Catalogo escolha={escolha} aoEscolher={escolher} />
          </Bloco>

          {/* Passo 2 aparece depois da escolha (staging: um passo de cada vez) */}
          <AnimatePresence>
            {escolheu && (
              <motion.div
                ref={detalhes}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0, transition: { duration: DURACAO.entrada, ease: EASE_SAIDA } }}
                exit={{ opacity: 0, y: 8, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
                className="scroll-mt-24"
              >
                <Passo n={2} titulo="Conte os detalhes" />
                <div
                  {...soltar.props}
                  className={cn(
                    "flex flex-col gap-4 rounded-2xl border bg-superficie p-4 transition-[border-color,box-shadow] sm:p-5",
                    soltar.sobre ? "border-marca-500 shadow-[0_0_0_4px_rgb(109_93_252/0.15)]" : "border-borda",
                  )}
                >
                  {escolha === OUTRO && (
                    <Campo rotulo="Assunto" required maxLength={300} placeholder="Resumo em uma frase" value={assuntoLivre} onChange={(e) => setAssuntoLivre(e.currentTarget.value)} />
                  )}
                  <AnimatePresence mode="wait">
                    {item?.descricao && (
                      <motion.p
                        key={item.id}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0 }}
                        className="flex items-start gap-2.5 rounded-xl bg-amber-500/10 px-3.5 py-3 text-sm text-amber-800 dark:text-amber-200"
                      >
                        <IconBulb size={18} className="mt-px shrink-0" />
                        {item.descricao}
                      </motion.p>
                    )}
                  </AnimatePresence>
                  <AreaTexto
                    rotulo="Descrição"
                    required
                    placeholder="O que aconteceu? Desde quando? Já tentou algo?"
                    value={descricao}
                    onChange={(e) => setDescricao(e.currentTarget.value)}
                    className="[&_textarea]:min-h-36"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} desabilitado={abrir.isPending} />
                    <span className="text-[11px] text-suave">Arraste arquivos para cá · até 20 MB cada</span>
                  </div>
                </div>

                {ehOperador && (
                  <div className="mt-6">
                    <Passo n={3} titulo="Atendimento (operador)" />
                    <Cartao className="flex flex-col gap-4 p-4 sm:p-5">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Selecao
                          rotulo="Solicitante"
                          vazio={`Eu mesmo (${usuario?.nome ?? ""})`}
                          value={solicitanteId}
                          onChange={(e) => setSolicitanteId(e.currentTarget.value)}
                          opcoes={(usuarios.data ?? []).filter((u) => u.id !== usuario?.id).map((u) => ({ valor: u.id, rotulo: u.nome }))}
                        />
                        <Selecao rotulo="Canal" vazio="Internamente (padrão)" value={canalId} onChange={(e) => setCanalId(e.currentTarget.value)} opcoes={(canais.data ?? []).map((c) => ({ valor: c.id, rotulo: c.nome }))} />
                        <Selecao rotulo="Impacto" vazio={item ? `Do catálogo (${item.impacto})` : "Baixo (padrão)"} value={impacto} onChange={(e) => setImpacto(e.currentTarget.value)} opcoes={NIVEIS} />
                        <Selecao rotulo="Urgência" vazio={item ? `Do catálogo (${item.urgencia})` : "Baixa (padrão)"} value={urgencia} onChange={(e) => setUrgencia(e.currentTarget.value)} opcoes={NIVEIS} />
                      </div>
                      <div>
                        <button type="button" aria-expanded={manual} onClick={() => setManual((m) => !m)} className="flex items-center gap-1.5 text-xs font-medium text-suave hover:text-texto">
                          <IconAdjustmentsHorizontal size={15} />
                          Classificar manualmente (sobrepõe o catálogo)
                          <motion.span animate={{ rotate: manual ? 180 : 0 }} transition={MOLA}>
                            <IconChevronDown size={14} />
                          </motion.span>
                        </button>
                        <AnimatePresence initial={false}>
                          {manual && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1, transition: { duration: DURACAO.base, ease: EASE_SAIDA } }}
                              exit={{ height: 0, opacity: 0, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
                              className="overflow-hidden"
                            >
                              <div className="grid gap-3 pt-3 sm:grid-cols-2">
                                <Selecao rotulo="Grupo" vazio="—" value={classe.grupo} onChange={(e) => setClasse({ ...classe, grupo: e.currentTarget.value })} opcoes={(grupos.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
                                <Selecao rotulo="Tipo de ocorrência" vazio="—" value={classe.ocorrencia} onChange={(e) => setClasse({ ...classe, ocorrencia: e.currentTarget.value })} opcoes={(ocorrencias.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
                                <Selecao rotulo="Categoria" vazio="—" value={classe.categoria} onChange={(e) => setClasse({ ...classe, categoria: e.currentTarget.value, sub: "" })} opcoes={(categorias.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
                                <Selecao rotulo="Sub-categoria" vazio={classe.categoria ? "—" : "Escolha a categoria"} disabled={!classe.categoria} value={classe.sub} onChange={(e) => setClasse({ ...classe, sub: e.currentTarget.value })} opcoes={(subs.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
                                <Selecao rotulo="Tipo" vazio="—" value={classe.tipo} onChange={(e) => setClasse({ ...classe, tipo: e.currentTarget.value })} opcoes={(tipos.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </Cartao>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* resumo sempre visível: a pessoa vê o que vai acontecer antes de enviar */}
        <Bloco className="lg:sticky lg:top-20">
          <Cartao className="flex flex-col gap-4 p-5">
            <h2 className="text-xs font-semibold tracking-wider text-suave uppercase">Resumo</h2>
            <dl className="flex flex-col gap-3 text-sm">
              <div>
                <dt className="text-xs text-suave">Assunto</dt>
                <dd className="mt-0.5 font-medium break-words">
                  {item?.nome ?? (escolha === OUTRO ? assuntoLivre.trim() || "Assunto livre" : <span className="font-normal text-suave">Escolha um assunto</span>)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-suave">Vai para a equipe</dt>
                <dd className="mt-0.5">
                  {grupoDestino ?? <span className="text-suave">{escolha === OUTRO ? "a equipe vai classificar" : "—"}</span>}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-suave">Prioridade</dt>
                <dd className="mt-1">
                  <AnimatePresence mode="wait" initial={false}>
                    {escolheu && prioridade ? (
                      <motion.span key={prioridade.id} className="inline-block" initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -6, opacity: 0 }} transition={MOLA_VIVA}>
                        <SeloPrioridade prioridade={prioridade} />
                      </motion.span>
                    ) : (
                      <span className="text-suave">—</span>
                    )}
                  </AnimatePresence>
                </dd>
              </div>
              {arquivos.length > 0 && (
                <div>
                  <dt className="text-xs text-suave">Anexos</dt>
                  <dd className="mt-0.5">{arquivos.length} arquivo(s)</dd>
                </div>
              )}
            </dl>
            <Botao type="submit" className="w-full" disabled={!pronto} carregando={abrir.isPending} icone={<IconSend size={16} />}>
              Abrir chamado
            </Botao>
            <p className="text-center text-[11px] text-suave">
              {pronto ? "Ctrl + Enter também envia" : !escolheu ? "Comece escolhendo o assunto" : "Falta descrever o problema"}
            </p>
          </Cartao>
        </Bloco>
      </form>
    </Pagina>
  );
}
