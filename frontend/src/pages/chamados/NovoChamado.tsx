/**
 * "Criar Chamado": janela sobre a lista, no mesmo jeito do Portal do Solicitante do Desk.
 *
 * 1. Assunto — guiado: Setor (TI, Fiscal…) → Área que resolve → Assunto; ou busca direta.
 *    "Não encontrei" vira assunto livre, que já vai para a área escolhida.
 * 2. Ao escolher: aviso de chamados repetidos, orientação, campos extras do assunto.
 * 3. Descrição + anexos. "Continuar criando" mantém a janela aberta para o próximo.
 */
import {
  IconAdjustmentsHorizontal,
  IconAlertTriangle,
  IconBulb,
  IconCheck,
  IconChevronDown,
  IconArrowLeft,
  IconChevronRight,
  IconInfoCircle,
  IconLayoutColumns,
  IconLayoutList,
  IconList,
  IconPencilPlus,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  useId,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router";

import { api, enviarArquivo } from "@/api/client";
import {
  useCadastroAtivo,
  useCatalogo,
  useMatriz,
  useSubCategorias,
  useUsuarios,
} from "@/api/opcoes";
import type {
  CampoExtra,
  ChamadoDetalhe,
  ItemCatalogo,
  Repeticao,
} from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { ErroCarregar } from "@/components/Pagina";
import {
  SeletorArquivos,
  useSoltarArquivos,
  validarArquivos,
} from "@/pages/chamados/Arquivos";
import { IconeEquipe, IconeSetor } from "@/pages/chamados/iconesSetor";
import { SeloPrioridade } from "@/pages/chamados/visual";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import {
  DURACAO,
  EASE_ENTRADA,
  EASE_SAIDA,
  MOLA,
  MOLA_VIVA,
} from "@/ui/movimento";
import { Modal } from "@/ui/Modal";
import { AreaTexto, Entrada, Selecao } from "@/ui/Selecao";

const OUTRO = "outro" as const;
type Escolha = number | typeof OUTRO | null;
type Valores = Record<number, string | string[]>;

const NIVEIS = [
  { valor: 1, rotulo: "Baixa" },
  { valor: 2, rotulo: "Média" },
  { valor: 3, rotulo: "Alta" },
];

const num = (v: string) => (v ? Number(v) : undefined);

/** Comparação sem acento e sem maiúsculas ("configuracao" acha "CONFIGURAÇÃO"). */
const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");

/** Preferência que fica salva no navegador (colunas dos campos extras). */
function usePreferencia<T extends string>(
  chave: string,
  padrao: T,
): [T, (v: T) => void] {
  const [valor, setValor] = useState<T>(
    () => (localStorage.getItem(chave) as T | null) ?? padrao,
  );
  return [valor, (v) => (localStorage.setItem(chave, v), setValor(v))];
}

/* =====================================================================
   Assunto — guiado: Setor → Área → Assunto (ou busca direta)
   ===================================================================== */

/** Onde o solicitante está no caminho. setor: id do setor ou "outros"; area: id do grupo ou null (todas). */
interface Caminho {
  setor: string | null;
  area: number | null;
}
const INICIO: Caminho = { setor: null, area: null };
/** "Não sei qual área": todos os assuntos do setor. */
const TODAS = -1;
const SEM_SETOR = "outros";

const chaveSetor = (i: ItemCatalogo) =>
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
function partes(i: ItemCatalogo) {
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
          "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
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

function GuiaAssunto({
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
      {setor && (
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
            className="max-h-80 overflow-y-auto overscroll-contain"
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
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                {area?.descricao && (
                  <p className="text-sm text-suave">{area.descricao}</p>
                )}
                <div
                  className="max-h-[22rem] overflow-y-auto overscroll-contain rounded-2xl border border-borda p-1.5"
                  data-lenis-prevent
                >
                  {[...secoes.entries()]
                    .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
                    .map(([secao, lista]) => (
                      <section key={secao} className="mb-1">
                        <h4 className="sticky top-0 z-10 bg-superficie/95 px-3 pt-2.5 pb-1 text-[11px] font-semibold tracking-wide text-suave uppercase backdrop-blur">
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

/* =====================================================================
   Campos extras do assunto
   ===================================================================== */

/** Máscara simples: "0" = dígito, o resto é fixo (ex.: 000.000.000-00). */
function aplicarMascara(valor: string, mascara: string) {
  const digitos = valor.replace(/\D/g, "");
  let saida = "";
  let d = 0;
  for (const m of mascara) {
    if (d >= digitos.length) break;
    if (m === "0") saida += digitos[d++];
    else saida += m;
  }
  return saida;
}

function CampoExtraEntrada({
  campo,
  valor,
  aoMudar,
}: {
  campo: CampoExtra;
  valor: string | string[] | undefined;
  aoMudar: (v: string | string[]) => void;
}) {
  const id = useId();
  const texto = typeof valor === "string" ? valor : "";
  const comum = { id, required: campo.obrigatorio, "aria-label": campo.nome };

  let controle: ReactNode;
  if (campo.tipo === "L" && campo.multipla) {
    const marcados = Array.isArray(valor) ? valor : [];
    controle = (
      <div
        role="group"
        aria-label={campo.nome}
        className="flex flex-wrap gap-1.5"
      >
        {campo.opcoes.map((o) => {
          const ligado = marcados.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={ligado}
              onClick={() =>
                aoMudar(
                  ligado ? marcados.filter((m) => m !== o) : [...marcados, o],
                )
              }
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors",
                ligado
                  ? "border-marca-500 bg-marca-500 text-white"
                  : "border-borda text-suave hover:text-texto",
              )}
            >
              {ligado && <IconCheck size={12} stroke={3} />} {o}
            </button>
          );
        })}
      </div>
    );
  } else if (campo.tipo === "L") {
    controle = (
      <Selecao
        {...comum}
        vazio="Selecione…"
        value={texto}
        onChange={(e) => aoMudar(e.currentTarget.value)}
        opcoes={campo.opcoes.map((o) => ({ valor: o, rotulo: o }))}
      />
    );
  } else if (campo.tipo === "D") {
    controle = (
      <Entrada
        {...comum}
        type="date"
        value={texto}
        onChange={(e) => aoMudar(e.currentTarget.value)}
        className="sm:max-w-48"
      />
    );
  } else if (campo.tipo === "N") {
    controle = (
      <Entrada
        {...comum}
        inputMode="decimal"
        value={texto}
        onChange={(e) =>
          aoMudar(e.currentTarget.value.replace(/[^\d.,-]/g, ""))
        }
      />
    );
  } else {
    const mascara =
      campo.mascara && /0/.test(campo.mascara) ? campo.mascara : null;
    controle = (
      <Entrada
        {...comum}
        value={texto}
        maxLength={mascara ? mascara.length : 4000}
        placeholder={mascara ?? undefined}
        inputMode={mascara ? "numeric" : undefined}
        onChange={(e) =>
          aoMudar(
            mascara
              ? aplicarMascara(e.currentTarget.value, mascara)
              : e.currentTarget.value,
          )
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="flex items-center gap-1 text-xs font-medium text-suave"
      >
        {campo.nome}
        {campo.obrigatorio && <span className="text-marca-400">*</span>}
        {campo.ajuda && (
          <span
            title={campo.ajuda}
            aria-label={campo.ajuda}
            className="cursor-help text-marca-500"
          >
            <IconInfoCircle size={14} />
          </span>
        )}
      </label>
      {controle}
      {campo.ajuda && campo.tipo === "D" && (
        <span className="text-[11px] text-suave">{campo.ajuda}</span>
      )}
    </div>
  );
}

function vazio(v: string | string[] | undefined) {
  return Array.isArray(v) ? v.length === 0 : !v?.trim();
}

/* =====================================================================
   Avisos do assunto (repetição e orientação)
   ===================================================================== */

function Aviso({
  icone,
  tom,
  children,
}: {
  icone: ReactNode;
  tom: "info" | "atencao";
  children: ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0 }}
      className={cn(
        "flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm",
        tom === "info"
          ? "bg-sky-500/10 text-sky-800 dark:text-sky-200"
          : "bg-amber-500/10 text-amber-800 dark:text-amber-200",
      )}
    >
      <span className="mt-px shrink-0">{icone}</span>
      <div>{children}</div>
    </motion.div>
  );
}

function AvisoRepeticao({ item }: { item: ItemCatalogo }) {
  const consulta = useQuery({
    queryKey: ["catalogo", item.id, "repeticao"],
    queryFn: () => api<Repeticao>(`/catalogo/${item.id}/repeticao`),
  });
  const r = consulta.data;
  if (!r || (r.abertos === 0 && r.finalizados_recentes === 0)) return null;
  const plural = (n: number, um: string, varios: string) =>
    `${n} ${n === 1 ? um : varios}`;
  return (
    <Aviso icone={<IconInfoCircle size={18} />} tom="info">
      {r.abertos > 0 && (
        <p>
          Você já possui{" "}
          {plural(r.abertos, "chamado aberto", "chamados abertos")} com este
          mesmo assunto.
        </p>
      )}
      {r.finalizados_recentes > 0 && (
        <p>
          Você possui {plural(r.finalizados_recentes, "chamado", "chamados")}{" "}
          deste mesmo assunto{" "}
          {r.finalizados_recentes === 1 ? "finalizado" : "finalizados"} nos
          últimos {r.dias} dias.
        </p>
      )}
    </Aviso>
  );
}

/* =====================================================================
   Janela
   ===================================================================== */

export function CriarChamado({
  aberto,
  aoFechar,
}: {
  aberto: boolean;
  aoFechar: () => void;
}) {
  const { usuario, ehOperador } = useUsuario();
  const avisar = useAvisos();
  const navegar = useNavigate();
  const queryClient = useQueryClient();
  const idForm = useId();

  const [colunas, setColunas] = usePreferencia<"1" | "2">(
    "shoulderdesk.camposExtras.colunas",
    "2",
  );
  const [continuar, setContinuar] = useState(false);

  const [escolha, setEscolha] = useState<Escolha>(null);
  const [caminho, setCaminho] = useState<Caminho>(INICIO);
  const [trocando, setTrocando] = useState(false);
  const [assuntoLivre, setAssuntoLivre] = useState("");
  const [valores, setValores] = useState<Valores>({});
  const [descricao, setDescricao] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  // só operador
  const [solicitanteId, setSolicitanteId] = useState("");
  const [urgencia, setUrgencia] = useState("");
  const [atendimento, setAtendimento] = useState(false);
  const [manual, setManual] = useState(false);
  const [classe, setClasse] = useState({
    grupo: "",
    ocorrencia: "",
    categoria: "",
    sub: "",
    tipo: "",
  });

  const catalogo = useCatalogo();
  const matriz = useMatriz();
  const usuarios = useUsuarios(ehOperador && aberto);
  const grupos = useCadastroAtivo("grupos", ehOperador && manual);
  const ocorrencias = useCadastroAtivo(
    "tipos-ocorrencia",
    ehOperador && manual,
  );
  const categorias = useCadastroAtivo("categorias", ehOperador && manual);
  const tipos = useCadastroAtivo("tipos", ehOperador && manual);
  const subs = useSubCategorias(
    classe.categoria ? Number(classe.categoria) : null,
  );

  const itens = useMemo(() => catalogo.data ?? [], [catalogo.data]);
  const item =
    typeof escolha === "number"
      ? itens.find((i) => i.id === escolha)
      : undefined;
  const escolheu = escolha !== null;

  const urg = Number(urgencia) || item?.urgencia || 1;
  const prioridade = matriz.data?.find(
    (m) => m.impacto === (item?.impacto || 1) && m.urgencia === urg,
  )?.prioridade;

  const soltar = useSoltarArquivos((lista) =>
    setArquivos((a) => [...a, ...validarArquivos(lista, avisar)]),
  );

  function limpar() {
    setEscolha(null);
    setCaminho(INICIO);
    setTrocando(false);
    setAssuntoLivre("");
    setValores({});
    setDescricao("");
    setArquivos([]);
    setSolicitanteId("");
    setUrgencia("");
    setManual(false);
    setClasse({ grupo: "", ocorrencia: "", categoria: "", sub: "", tipo: "" });
  }

  function fechar() {
    limpar();
    aoFechar();
  }

  function escolher(e: Escolha) {
    if (e !== escolha) setValores({}); // cada assunto tem o seu formulário
    setEscolha(e);
  }

  // o que ainda falta (mostrado ao lado do botão Criar)
  const faltando: string[] = [];
  if (!escolheu) faltando.push("o assunto");
  if (escolha === OUTRO && !assuntoLivre.trim())
    faltando.push("o assunto (texto)");
  for (const c of item?.campos_extras ?? [])
    if (c.obrigatorio && vazio(valores[c.id])) faltando.push(c.nome);
  if (!descricao.trim()) faltando.push("a descrição");
  if (item?.exige_anexo && arquivos.length === 0) faltando.push("um anexo");
  const pronto = faltando.length === 0;

  const criar = useMutation({
    mutationFn: async () => {
      const campos_extras = Object.fromEntries(
        Object.entries(valores).filter(([, v]) => !vazio(v)),
      );
      const corpo = {
        auto_categoria_id: item?.id,
        assunto: escolha === OUTRO ? assuntoLivre.trim() : undefined,
        descricao: descricao.trim(),
        campos_extras,
        // assunto livre: vai para a área escolhida no caminho
        ...(escolha === OUTRO &&
          caminho.area !== null &&
          caminho.area > 0 && { grupo_id: caminho.area }),
        ...(ehOperador && {
          solicitante_id: num(solicitanteId),
          urgencia: num(urgencia),
          ...(manual && {
            ...(classe.grupo && { grupo_id: num(classe.grupo) }),
            tipo_ocorrencia_id: num(classe.ocorrencia),
            categoria_id: num(classe.categoria),
            sub_categoria_id: num(classe.sub),
            tipo_id: num(classe.tipo),
          }),
        }),
      };
      const chamado = await api<ChamadoDetalhe>("/chamados", {
        metodo: "POST",
        corpo,
      });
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
      await queryClient.invalidateQueries({ queryKey: ["catalogo"] });
      avisar({
        tipo: "sucesso",
        titulo: `Chamado #${chamado.codigo} criado`,
        mensagem: continuar
          ? "Pode criar o próximo."
          : "Você acompanha as respostas por aqui.",
      });
      if (falhas.length)
        avisar({
          tipo: "erro",
          titulo: "Alguns anexos não foram enviados",
          mensagem: falhas.join(" · "),
        });
      if (continuar) {
        limpar();
      } else {
        fechar();
        navegar(`/chamados/${chamado.id}`);
      }
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível criar o chamado",
        mensagem: e.message,
      }),
  });

  function enviar(e?: FormEvent) {
    e?.preventDefault();
    if (pronto && !criar.isPending) criar.mutate();
  }

  // "Voltar" do caminho Setor → Área → Assunto: um passo para trás
  const navegando = escolha === null || trocando;
  const areasNoSetor = useMemo(
    () =>
      new Set(
        itens
          .filter((i) => chaveSetor(i) === caminho.setor)
          .map((i) => i.grupo.id),
      ).size,
    [itens, caminho.setor],
  );
  function voltar() {
    if (caminho.area !== null && areasNoSetor > 1)
      setCaminho({ setor: caminho.setor, area: null });
    else setCaminho(INICIO);
  }

  const rodape = (
    <>
      {navegando && caminho.setor !== null && (
        <Botao
          type="button"
          variante="fantasma"
          icone={<IconArrowLeft size={16} />}
          onClick={voltar}
        >
          Voltar
        </Botao>
      )}
      <span className="mr-auto hidden min-w-0 truncate text-xs text-suave sm:block">
        {pronto ? "Ctrl + Enter também cria" : `Falta: ${faltando.join(", ")}`}
      </span>
      <label className="flex cursor-pointer items-center gap-2 text-sm select-none">
        <input
          type="checkbox"
          checked={continuar}
          onChange={(e) => setContinuar(e.currentTarget.checked)}
          className="size-4 accent-marca-500"
        />
        Continuar criando
      </label>
      <Botao
        type="submit"
        form={idForm}
        disabled={!pronto}
        carregando={criar.isPending}
      >
        Criar
      </Botao>
    </>
  );

  return (
    <Modal
      aberto={aberto}
      aoFechar={fechar}
      titulo="Criar Chamado"
      largura="xl"
      rodape={rodape}
    >
      <form
        id={idForm}
        onSubmit={enviar}
        onKeyDown={(e) =>
          e.key === "Enter" && (e.ctrlKey || e.metaKey) && enviar()
        }
        {...soltar.props}
        className={cn(
          "flex flex-col gap-5 rounded-xl transition-shadow",
          soltar.sobre && "shadow-[0_0_0_3px_rgb(109_93_252/0.4)]",
        )}
      >
        {/* ---------- assunto ---------- */}
        <section className="flex flex-col gap-2">
          <span className="text-sm font-medium">Assunto</span>
          {catalogo.error ? (
            <ErroCarregar erro={catalogo.error} />
          ) : catalogo.isPending ? (
            <div className="esqueleto h-40 rounded-2xl" />
          ) : (
            <GuiaAssunto
              itens={itens}
              escolha={escolha}
              aoEscolher={escolher}
              caminho={caminho}
              aoNavegar={setCaminho}
              trocando={trocando}
              setTrocando={setTrocando}
            />
          )}
        </section>

        <AnimatePresence>
          {escolheu && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { duration: DURACAO.entrada, ease: EASE_SAIDA },
              }}
              exit={{
                opacity: 0,
                y: 6,
                transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
              }}
              className="flex flex-col gap-5"
            >
              {/* ---------- avisos e assunto livre ---------- */}
              <div className="flex flex-col gap-2.5">
                {item && <AvisoRepeticao key={item.id} item={item} />}
                {item?.descricao && (
                  <Aviso icone={<IconBulb size={18} />} tom="atencao">
                    {item.descricao}
                  </Aviso>
                )}
                {escolha === OUTRO && (
                  <Campo
                    rotulo="Assunto (com suas palavras)"
                    required
                    maxLength={300}
                    placeholder="Resumo em uma frase"
                    value={assuntoLivre}
                    onChange={(e) => setAssuntoLivre(e.currentTarget.value)}
                  />
                )}
              </div>

              {/* ---------- campos extras ---------- */}
              {item && item.campos_extras.length > 0 && (
                <section className="rounded-2xl border border-borda p-4 sm:p-5">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h3 className="font-semibold">Campos Extras</h3>
                    <div
                      role="radiogroup"
                      aria-label="Colunas"
                      className="flex rounded-lg bg-superficie-2 p-0.5"
                    >
                      {(["1", "2"] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          role="radio"
                          aria-checked={colunas === c}
                          title={c === "1" ? "Uma coluna" : "Duas colunas"}
                          onClick={() => setColunas(c)}
                          className={cn(
                            "rounded-md p-1.5 transition-colors",
                            colunas === c
                              ? "bg-marca-500 text-white"
                              : "text-suave hover:text-texto",
                          )}
                        >
                          {c === "1" ? (
                            <IconLayoutList size={15} />
                          ) : (
                            <IconLayoutColumns size={15} />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div
                    className={cn(
                      "grid gap-x-6 gap-y-4",
                      colunas === "2" && "sm:grid-cols-2",
                    )}
                  >
                    {item.campos_extras.map((c) => (
                      <CampoExtraEntrada
                        key={c.id}
                        campo={c}
                        valor={valores[c.id]}
                        aoMudar={(v) =>
                          setValores((atual) => ({ ...atual, [c.id]: v }))
                        }
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* ---------- descrição e anexos ---------- */}
              <section className="grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4">
                <label className="pt-2.5 text-sm font-medium sm:text-right">
                  Descrição<span className="ml-0.5 text-marca-400">*</span>
                </label>
                <div className="flex flex-col gap-3">
                  <AreaTexto
                    aria-label="Descrição"
                    required
                    placeholder="O que aconteceu? Desde quando? Já tentou algo?"
                    value={descricao}
                    onChange={(e) => setDescricao(e.currentTarget.value)}
                    className="[&_textarea]:min-h-40"
                  />
                  <div className="flex flex-col gap-1.5">
                    <SeletorArquivos
                      arquivos={arquivos}
                      aoMudar={setArquivos}
                      desabilitado={criar.isPending}
                    />
                    <span
                      className={cn(
                        "text-[11px]",
                        item?.exige_anexo && arquivos.length === 0
                          ? "font-medium text-amber-600 dark:text-amber-300"
                          : "text-suave",
                      )}
                    >
                      {item?.exige_anexo && (
                        <>
                          <IconAlertTriangle
                            size={12}
                            className="mr-1 inline"
                          />
                          Este assunto exige pelo menos um anexo ·{" "}
                        </>
                      )}
                      Tamanho máximo por arquivo: 20 MB · também dá para
                      arrastar os arquivos para cá
                    </span>
                  </div>
                </div>
              </section>

              {/* ---------- operador ---------- */}
              {ehOperador && (
                <section className="rounded-2xl border border-borda p-4 sm:p-5">
                  <button
                    type="button"
                    aria-expanded={atendimento}
                    onClick={() => setAtendimento((a) => !a)}
                    className="flex w-full items-center gap-2 text-left"
                  >
                    <IconAdjustmentsHorizontal
                      size={17}
                      className="text-suave"
                    />
                    <span className="font-semibold">Atendimento</span>
                    <span className="truncate text-xs text-suave">
                      solicitante, urgência
                      {item ? ` · vai para ${item.grupo.nome}` : ""}
                    </span>
                    <span className="ml-auto flex items-center gap-2">
                      {prioridade && <SeloPrioridade prioridade={prioridade} />}
                      <motion.span
                        animate={{ rotate: atendimento ? 180 : 0 }}
                        transition={MOLA}
                        className="text-suave"
                      >
                        <IconChevronDown size={16} />
                      </motion.span>
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {atendimento && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{
                          height: "auto",
                          opacity: 1,
                          transition: {
                            duration: DURACAO.base,
                            ease: EASE_SAIDA,
                          },
                        }}
                        exit={{
                          height: 0,
                          opacity: 0,
                          transition: {
                            duration: DURACAO.micro,
                            ease: EASE_ENTRADA,
                          },
                        }}
                        className="overflow-hidden"
                      >
                        <div className="grid gap-3 pt-4 sm:grid-cols-2">
                          <Selecao
                            rotulo="Solicitante"
                            vazio={`Eu mesmo (${usuario?.nome ?? ""})`}
                            value={solicitanteId}
                            onChange={(e) =>
                              setSolicitanteId(e.currentTarget.value)
                            }
                            opcoes={(usuarios.data ?? [])
                              .filter((u) => u.id !== usuario?.id)
                              .map((u) => ({ valor: u.id, rotulo: u.nome }))}
                          />
                          <Selecao
                            rotulo="Urgência"
                            vazio={
                              item
                                ? `Do assunto (${NIVEIS[item.urgencia - 1].rotulo})`
                                : "Baixa (padrão)"
                            }
                            value={urgencia}
                            onChange={(e) => setUrgencia(e.currentTarget.value)}
                            opcoes={NIVEIS}
                          />
                        </div>
                        <button
                          type="button"
                          aria-expanded={manual}
                          onClick={() => setManual((m) => !m)}
                          className="mt-4 flex items-center gap-1.5 text-xs font-medium text-suave hover:text-texto"
                        >
                          Classificar manualmente (sobrepõe o assunto)
                          <motion.span
                            animate={{ rotate: manual ? 180 : 0 }}
                            transition={MOLA}
                          >
                            <IconChevronDown size={14} />
                          </motion.span>
                        </button>
                        {manual && (
                          <div className="grid gap-3 pt-3 sm:grid-cols-3">
                            <Selecao
                              rotulo="Grupo"
                              vazio="—"
                              value={classe.grupo}
                              onChange={(e) =>
                                setClasse({
                                  ...classe,
                                  grupo: e.currentTarget.value,
                                })
                              }
                              opcoes={(grupos.data ?? []).map((x) => ({
                                valor: x.id,
                                rotulo: x.nome,
                              }))}
                            />
                            <Selecao
                              rotulo="Tipo de ocorrência"
                              vazio="—"
                              value={classe.ocorrencia}
                              onChange={(e) =>
                                setClasse({
                                  ...classe,
                                  ocorrencia: e.currentTarget.value,
                                })
                              }
                              opcoes={(ocorrencias.data ?? []).map((x) => ({
                                valor: x.id,
                                rotulo: x.nome,
                              }))}
                            />
                            <Selecao
                              rotulo="Categoria"
                              vazio="—"
                              value={classe.categoria}
                              onChange={(e) =>
                                setClasse({
                                  ...classe,
                                  categoria: e.currentTarget.value,
                                  sub: "",
                                })
                              }
                              opcoes={(categorias.data ?? []).map((x) => ({
                                valor: x.id,
                                rotulo: x.nome,
                              }))}
                            />
                            <Selecao
                              rotulo="Sub-categoria"
                              vazio={
                                classe.categoria ? "—" : "Escolha a categoria"
                              }
                              disabled={!classe.categoria}
                              value={classe.sub}
                              onChange={(e) =>
                                setClasse({
                                  ...classe,
                                  sub: e.currentTarget.value,
                                })
                              }
                              opcoes={(subs.data ?? []).map((x) => ({
                                valor: x.id,
                                rotulo: x.nome,
                              }))}
                            />
                            <Selecao
                              rotulo="Tipo"
                              vazio="—"
                              value={classe.tipo}
                              onChange={(e) =>
                                setClasse({
                                  ...classe,
                                  tipo: e.currentTarget.value,
                                })
                              }
                              opcoes={(tipos.data ?? []).map((x) => ({
                                valor: x.id,
                                rotulo: x.nome,
                              }))}
                            />
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {/* Enter no meio do formulário não envia: só o botão Criar ou Ctrl + Enter */}
        <button type="submit" hidden disabled aria-hidden />
      </form>
    </Modal>
  );
}
