/**
 * Escolha guiada do assunto: Setor → Área → Assunto (ou busca direta).
 * "Não sei / não encontrei" vira assunto livre (OUTRO), que já vai para a área escolhida.
 */
import {
  IconCheck,
  IconChevronRight,
  IconList,
  IconPencilPlus,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { ItemCatalogo } from "@/api/tipos";
import { IconeEquipe, IconeSetor } from "@/pages/chamados/iconesSetor";
import { Botao } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA_VIVA } from "@/ui/movimento";

export const OUTRO = "outro" as const;
export type Escolha = number | typeof OUTRO | null;

/** Comparação sem acento e sem maiúsculas ("configuracao" acha "CONFIGURAÇÃO"). */
const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");

/** Onde o solicitante está no caminho. setor: id do setor ou "outros"; area: id do grupo ou null (todas). */
export interface Caminho {
  setor: string | null;
  area: number | null;
}
export const INICIO: Caminho = { setor: null, area: null };
/** "Não sei qual área": todos os assuntos do setor. */
const TODAS = -1;
/** áreas com até este tanto de assuntos não mostram a barra de busca */
const LISTA_CURTA = 12;
const SEM_SETOR = "outros";
/* altura das listas de assunto: o que sobra da janela (90dvh) depois do cabeçalho, caminho,
   busca e rodapé, para a lista caber inteira e só ela rolar (sem barra dentro de barra) */
const ALTURA_LISTA = "max-h-[max(11rem,calc(94dvh-19rem))]";

export const chaveSetor = (i: ItemCatalogo) =>
  i.setor ? String(i.setor.id) : SEM_SETOR;

interface SetorNo {
  chave: string;
  nome: string;
  descricao: string | null;
  icone: string | null;
  ordem: number;
  areas: Map<number, { area: ItemCatalogo["grupo"]; total: number }>;
}

function montarSetores(itens: ItemCatalogo[]): SetorNo[] {
  const mapa = new Map<string, SetorNo>();
  for (const i of itens) {
    const chave = chaveSetor(i);
    const no = mapa.get(chave) ?? {
      chave,
      nome: i.setor?.nome ?? "Outros",
      descricao: i.setor?.descricao ?? "Áreas que ainda não estão em um setor.",
      icone: i.setor?.icone ?? null,
      ordem: i.setor?.ordem ?? 9999,
      areas: new Map(),
    };
    const a = no.areas.get(i.grupo.id) ?? { area: i.grupo, total: 0 };
    a.total += 1;
    no.areas.set(i.grupo.id, a);
    mapa.set(chave, no);
  }
  return [...mapa.values()].sort(
    (a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

/** "TI - PAROU DE FUNCIONAR - B2C - VTEX" -> seção "PAROU DE FUNCIONAR › B2C", rótulo "VTEX". */
export function partes(i: ItemCatalogo) {
  const c = i.caminho;
  if (c.length <= 1) return { secao: "Geral", rotulo: i.nome };
  return {
    secao: (c.length >= 3 ? c.slice(1, -1) : c.slice(0, 1)).join(" › "),
    rotulo: c.at(-1)!,
  };
}

function CartaoOpcao({
  i,
  icone,
  titulo,
  descricao,
  rodape,
  tracejado,
  aoClicar,
}: {
  i: number;
  icone?: ReactNode;
  titulo: ReactNode;
  descricao?: ReactNode;
  rodape?: ReactNode;
  tracejado?: boolean;
  aoClicar: () => void;
}) {
  return (
    <motion.button
      type="button"
      onClick={aoClicar}
      initial={{ opacity: 0, y: 8 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { ...MOLA_VIVA, delay: Math.min(i, 12) * 0.03 },
      }}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.98 }}
      className={cn(
        "group flex min-h-28 flex-col items-start gap-2 rounded-2xl border p-4 text-left transition-colors",
        tracejado
          ? "border-2 border-dashed border-borda-forte text-suave hover:text-texto"
          : "border-borda bg-superficie-2/50 hover:border-marca-500/60 hover:bg-marca-500/[0.06]",
      )}
    >
      {icone && (
        <span
          className={cn(
            "flex size-10 items-center justify-center rounded-xl",
            tracejado ? "bg-superficie-2" : "bg-marca-500/10 text-marca-500",
          )}
        >
          {icone}
        </span>
      )}
      <span className="font-semibold">{titulo}</span>
      {descricao && (
        <span className="text-xs leading-relaxed text-suave">{descricao}</span>
      )}
      {rodape && (
        <span className="mt-auto pt-1 text-[11px] font-medium text-suave group-hover:text-marca-500">
          {rodape}
        </span>
      )}
    </motion.button>
  );
}

function LinhaAssunto({
  rotulo,
  detalhe,
  escolhido,
  aoClicar,
}: {
  rotulo: ReactNode;
  detalhe?: ReactNode;
  escolhido?: boolean;
  aoClicar: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={aoClicar}
        className={cn(
          "flex w-full items-center gap-3 rounded-xl px-3.5 py-3.5 text-left text-sm transition-colors",
          escolhido
            ? "bg-marca-500/10 text-marca-500"
            : "hover:bg-superficie-2",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{rotulo}</span>
          {detalhe && (
            <span className="block truncate text-xs text-suave">{detalhe}</span>
          )}
        </span>
        {escolhido ? (
          <IconCheck size={16} className="shrink-0" />
        ) : (
          <IconChevronRight size={16} className="shrink-0 text-suave" />
        )}
      </button>
    </li>
  );
}

export function GuiaAssunto({
  itens,
  escolha,
  aoEscolher,
  caminho,
  aoNavegar,
  trocando,
  setTrocando,
}: {
  itens: ItemCatalogo[];
  escolha: Escolha;
  aoEscolher: (e: Escolha) => void;
  caminho: Caminho;
  aoNavegar: (c: Caminho) => void;
  /** trocando o assunto já escolhido (o "Voltar" fica no rodapé do modal) */
  trocando: boolean;
  setTrocando: (v: boolean) => void;
}) {
  const [busca, setBusca] = useState("");
  const campoBusca = useRef<HTMLInputElement>(null);
  const setores = useMemo(() => montarSetores(itens), [itens]);
  const setor = setores.find((s) => s.chave === caminho.setor);
  const area =
    caminho.area !== null && caminho.area > 0
      ? setor?.areas.get(caminho.area)?.area
      : undefined;
  const escolhido =
    typeof escolha === "number"
      ? itens.find((i) => i.id === escolha)
      : undefined;

  // com o assunto escolhido, a escolha vira um resumo (dá para trocar)
  const resumido = escolha !== null && !trocando;

  // a busca vale só para o setor/área em que foi digitada
  useEffect(() => setBusca(""), [caminho.setor, caminho.area]);

  function irPara(c: Caminho) {
    aoNavegar(c);
  }

  function abrirSetor(s: SetorNo) {
    // setor com uma área só: já entra na área
    irPara({
      setor: s.chave,
      area: s.areas.size === 1 ? [...s.areas.keys()][0] : null,
    });
  }

  function escolher(e: Escolha, i?: ItemCatalogo) {
    if (i) aoNavegar({ setor: chaveSetor(i), area: i.grupo.id });
    aoEscolher(e);
    setBusca("");
    setTrocando(false);
  }

  const termos = normalizar(busca).split(/\s+/).filter(Boolean);
  // passo 2: assuntos do setor que batem com a busca
  const encontrados = termos.length
    ? itens.filter(
        (i) =>
          chaveSetor(i) === caminho.setor &&
          termos.every((t) =>
            normalizar(
              `${i.nome} ${i.grupo.nome} ${i.setor?.nome ?? ""}`,
            ).includes(t),
          ),
      )
    : [];

  // assuntos do passo 3 (área escolhida, ou o setor todo)
  const daVez = setor
    ? itens.filter(
        (i) =>
          chaveSetor(i) === setor.chave &&
          (caminho.area === null ||
            caminho.area === TODAS ||
            i.grupo.id === caminho.area) &&
          termos.every((t) => normalizar(i.nome).includes(t)),
      )
    : [];
  // lista curta (ex.: Engenharia de Dados): cabe inteira, a busca só atrapalha
  const totalDaVez = setor
    ? itens.filter(
        (i) =>
          chaveSetor(i) === setor.chave &&
          (caminho.area === null ||
            caminho.area === TODAS ||
            i.grupo.id === caminho.area),
      ).length
    : 0;
  const secoes = new Map<string, ItemCatalogo[]>();
  for (const i of daVez) {
    const { secao } = partes(i);
    secoes.set(secao, [...(secoes.get(secao) ?? []), i]);
  }
  const passo = !setor
    ? 1
    : caminho.area === null && setor.areas.size > 1
      ? 2
      : 3;

  if (resumido) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-marca-500/40 bg-marca-500/[0.05] p-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-marca-500/10 text-marca-500">
          {escolhido ? (
            <IconeSetor nome={escolhido.setor?.icone} size={20} />
          ) : (
            <IconPencilPlus size={20} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-suave">
            {escolhido
              ? `${escolhido.setor?.nome ?? "Outros"} › ${escolhido.grupo.nome}`
              : [setor?.nome, area?.nome].filter(Boolean).join(" › ") ||
                "Sem área definida"}
          </span>
          <span className="block font-medium">
            {escolhido
              ? partes(escolhido).rotulo
              : "Outro assunto (descrever com minhas palavras)"}
          </span>
          {escolhido && (
            <span className="block truncate text-xs text-suave">
              {partes(escolhido).secao}
            </span>
          )}
        </span>
        <Botao
          type="button"
          variante="fantasma"
          tamanho="sm"
          onClick={() => setTrocando(true)}
        >
          Trocar
        </Botao>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* caminho */}
      <nav
        aria-label="Caminho"
        className="flex flex-wrap items-center gap-1 text-sm"
      >
        <Passo
          numero={1}
          ativo={passo === 1}
          feito={!!setor}
          onClick={() => irPara(INICIO)}
        >
          {setor ? setor.nome : "Setor"}
        </Passo>
        <IconChevronRight size={14} className="text-suave" />
        <Passo
          numero={2}
          ativo={passo === 2}
          feito={passo === 3 && !!setor}
          disabled={!setor || setor.areas.size === 1}
          onClick={() => setor && irPara({ setor: setor.chave, area: null })}
        >
          {area
            ? area.nome
            : passo === 3 && setor && setor.areas.size > 1
              ? "Todas as áreas"
              : "Área"}
        </Passo>
        <IconChevronRight size={14} className="text-suave" />
        <Passo numero={3} ativo={passo === 3} disabled>
          Assunto
        </Passo>
        {trocando && (
          <button
            type="button"
            onClick={() => setTrocando(false)}
            className="ml-auto text-xs font-medium text-suave hover:text-texto"
          >
            Manter o assunto escolhido
          </button>
        )}
      </nav>
      {/* busca: só depois de escolher o setor (procura no setor ou na área) */}
      {setor && !(passo === 3 && totalDaVez <= LISTA_CURTA) && (
        <Campo
          ref={campoBusca}
          data-autofocus
          aria-label="Buscar assunto"
          placeholder={`Buscar assunto em ${area?.nome ?? setor.nome} (ex.: impressora, acesso…)`}
          icone={<IconSearch size={15} />}
          value={busca}
          onChange={(e) => setBusca(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && busca)
              (e.stopPropagation(), setBusca(""));
            if (e.key === "Enter" && encontrados.length)
              (e.preventDefault(), escolher(encontrados[0].id, encontrados[0]));
          }}
          direita={
            busca ? (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => (setBusca(""), campoBusca.current?.focus())}
                className="rounded-md p-0.5 text-suave hover:text-texto"
              >
                <IconX size={14} />
              </button>
            ) : undefined
          }
        />
      )}
      {passo === 2 && busca ? (
        <div className="rounded-2xl border border-borda p-1.5">
          <ul
            className={cn(ALTURA_LISTA, "overflow-y-auto overscroll-contain")}
            data-lenis-prevent
            aria-label="Assuntos encontrados"
          >
            {encontrados.slice(0, 60).map((i) => (
              <LinhaAssunto
                key={i.id}
                rotulo={i.nome}
                detalhe={`${i.setor?.nome ?? "Outros"} › ${i.grupo.nome}`}
                escolhido={escolha === i.id}
                aoClicar={() => escolher(i.id, i)}
              />
            ))}
            {encontrados.length === 0 && (
              <li className="px-3 py-2 text-sm text-suave">
                Nenhum assunto com “{busca}”.
              </li>
            )}
            <LinhaAssunto
              rotulo={
                <span className="flex items-center gap-2">
                  <IconPencilPlus size={15} /> Não encontrei: descrever com
                  minhas palavras
                </span>
              }
              aoClicar={() => escolher(OUTRO)}
            />
          </ul>
        </div>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${passo}-${caminho.setor}-${caminho.area}`}
            initial={{ opacity: 0, x: 12 }}
            animate={{
              opacity: 1,
              x: 0,
              transition: { duration: DURACAO.base, ease: EASE_SAIDA },
            }}
            exit={{
              opacity: 0,
              x: -12,
              transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
            }}
          >
            {passo === 1 && (
              <>
                <p className="mb-3 text-sm text-suave">
                  Qual setor da empresa resolve o seu pedido?
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {setores.map((s, i) => (
                    <CartaoOpcao
                      key={s.chave}
                      i={i}
                      icone={<IconeSetor nome={s.icone} size={20} />}
                      titulo={s.nome}
                      descricao={s.descricao}
                      rodape={
                        s.areas.size === 1
                          ? [...s.areas.values()][0].area.nome
                          : `${s.areas.size} áreas`
                      }
                      aoClicar={() => abrirSetor(s)}
                    />
                  ))}
                  <CartaoOpcao
                    i={setores.length}
                    tracejado
                    icone={<IconPencilPlus size={20} />}
                    titulo="Não sei / não encontrei"
                    descricao="Descreva com suas palavras: a equipe encaminha para a área certa."
                    aoClicar={() => escolher(OUTRO)}
                  />
                </div>
              </>
            )}

            {passo === 2 && setor && (
              <>
                <p className="mb-3 text-sm text-suave">
                  Qual área de {setor.nome} cuida disso?
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {[...setor.areas.values()]
                    .sort((a, b) =>
                      a.area.nome.localeCompare(b.area.nome, "pt-BR"),
                    )
                    .map(({ area: a, total }, i) => (
                      <CartaoOpcao
                        key={a.id}
                        i={i}
                        icone={<IconeEquipe nome={a.icone} size={20} />}
                        titulo={a.nome}
                        descricao={a.descricao}
                        rodape={`${total} ${total === 1 ? "assunto" : "assuntos"}`}
                        aoClicar={() =>
                          irPara({ setor: setor.chave, area: a.id })
                        }
                      />
                    ))}
                  <CartaoOpcao
                    i={setor.areas.size}
                    tracejado
                    icone={<IconList size={20} />}
                    titulo="Não sei qual área"
                    descricao={`Ver todos os assuntos de ${setor.nome}.`}
                    aoClicar={() => irPara({ setor: setor.chave, area: TODAS })}
                  />
                </div>
              </>
            )}

            {passo === 3 && setor && (
              <div className="flex flex-col gap-3">
                <div
                  className={cn(
                    ALTURA_LISTA,
                    "overflow-y-auto overscroll-contain rounded-2xl border border-borda p-2",
                  )}
                  data-lenis-prevent
                >
                  {[...secoes.entries()]
                    .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
                    .map(([secao, lista]) => (
                      <section key={secao} className="mb-2">
                        <h4 className="sticky -top-1.5 z-10 bg-superficie/95 px-3.5 pt-4 pb-1.5 text-[11px] font-semibold tracking-wide text-suave uppercase backdrop-blur">
                          {secao}
                        </h4>
                        <ul>
                          {lista.map((i) => (
                            <LinhaAssunto
                              key={i.id}
                              rotulo={partes(i).rotulo}
                              detalhe={
                                caminho.area === null || caminho.area === TODAS
                                  ? i.grupo.nome
                                  : undefined
                              }
                              escolhido={escolha === i.id}
                              aoClicar={() => escolher(i.id, i)}
                            />
                          ))}
                        </ul>
                      </section>
                    ))}
                  {daVez.length === 0 && (
                    <p className="px-3 py-2 text-sm text-suave">
                      Nenhum assunto com “{busca}”.
                    </p>
                  )}
                  <ul className="mt-1 border-t border-borda pt-1">
                    <LinhaAssunto
                      rotulo={
                        <span className="flex items-center gap-2">
                          <IconPencilPlus size={15} /> Não encontrei: descrever
                          com minhas palavras
                        </span>
                      }
                      detalhe={
                        area
                          ? `O chamado vai direto para ${area.nome}.`
                          : undefined
                      }
                      escolhido={escolha === OUTRO}
                      aoClicar={() => escolher(OUTRO)}
                    />
                  </ul>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  );
}

function Passo({
  numero,
  ativo,
  feito,
  disabled,
  onClick,
  children,
}: {
  numero: number;
  ativo?: boolean;
  feito?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || ativo}
      aria-current={ativo ? "step" : undefined}
      className={cn(
        "flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm font-medium transition-colors",
        ativo
          ? "bg-marca-500/10 text-marca-500"
          : feito
            ? "text-texto hover:bg-superficie-2"
            : "text-suave",
        disabled && !ativo && "cursor-default",
      )}
    >
      <span
        className={cn(
          "flex size-5 items-center justify-center rounded-full text-[11px]",
          ativo
            ? "bg-marca-500 text-white"
            : feito
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              : "bg-superficie-2",
        )}
      >
        {feito && !ativo ? <IconCheck size={12} /> : numero}
      </span>
      {children}
    </button>
  );
}
