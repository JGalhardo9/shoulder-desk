import { IconCheck, IconChevronDown } from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA } from "@/ui/movimento";

const BASE =
  "w-full rounded-xl border border-borda bg-superficie text-sm outline-none transition-[border-color,box-shadow] duration-200 " +
  "focus:border-marca-500/70 focus:shadow-[0_0_0_4px_rgb(109_93_252/0.15)] disabled:opacity-50";

function Rotulo({ id, idRotulo, texto, obrigatorio }: { id: string; idRotulo?: string; texto?: string; obrigatorio?: boolean }) {
  if (!texto) return null;
  return (
    <label id={idRotulo} htmlFor={id} className="text-xs font-medium text-suave">
      {texto}
      {obrigatorio && <span className="ml-0.5 text-marca-400">*</span>}
    </label>
  );
}

export interface Opcao {
  valor: string | number;
  rotulo: string;
  /** opções seguidas com o mesmo grupo ficam juntas sob um título */
  grupo?: string;
}

function agrupar(opcoes: Opcao[]): { grupo?: string; itens: Opcao[] }[] {
  const blocos: { grupo?: string; itens: Opcao[] }[] = [];
  for (const o of opcoes) {
    const ultimo = blocos.at(-1);
    if (ultimo && ultimo.grupo === o.grupo) ultimo.itens.push(o);
    else blocos.push({ grupo: o.grupo, itens: [o] });
  }
  return blocos;
}

/** Sem acento e em minúsculas, para "digitar a letra e pular". */
const normalizar = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const ALTURA_MAX = 288;
const MARGEM = 8;

interface Posicao {
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
  paraCima: boolean;
}

/** Posição fixa da lista, colada ao botão; abre para cima se faltar espaço embaixo. */
function calcularPosicao(el: HTMLElement): Posicao {
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const abaixo = vh - r.bottom - MARGEM;
  const acima = r.top - MARGEM;
  const paraCima = abaixo < Math.min(ALTURA_MAX, 200) && acima > abaixo;
  const maxWidth = Math.max(r.width, Math.min(360, vw - MARGEM * 2));
  return {
    left: Math.max(MARGEM, Math.min(r.left, vw - r.width - MARGEM)),
    minWidth: r.width,
    maxWidth,
    maxHeight: Math.max(120, Math.min(ALTURA_MAX, (paraCima ? acima : abaixo) - 4)),
    top: paraCima ? undefined : r.bottom + 6,
    bottom: paraCima ? vh - r.top + 6 : undefined,
    paraCima,
  };
}

type PropsSelecao = Omit<ComponentProps<"select">, "children"> & {
  rotulo?: string;
  opcoes: Opcao[];
  vazio?: string;
  compacto?: boolean;
};

/**
 * Lista de escolha com visual próprio (a lista do sistema operacional não segue o tema).
 * Padrão ARIA "combobox só de seleção": o foco fica no botão e o item em destaque é
 * indicado por aria-activedescendant. Um <select> oculto guarda o valor e dispara o
 * onChange de verdade, então as telas continuam usando `e.currentTarget.value`.
 */
export function Selecao({
  rotulo,
  opcoes,
  vazio,
  compacto,
  className,
  value,
  defaultValue,
  onChange,
  name,
  required,
  disabled,
  form,
  ...resto
}: PropsSelecao) {
  const id = useId();
  const idLista = `${id}-lista`;
  const idRotulo = `${id}-rotulo`;
  const botao = useRef<HTMLButtonElement>(null);
  const nativo = useRef<HTMLSelectElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const busca = useRef({ texto: "", timer: 0 });

  const [interno, setInterno] = useState(() => String(defaultValue ?? ""));
  const atual = value !== undefined && value !== null ? String(value) : interno;

  // itens na ordem em que aparecem (a opção vazia primeiro)
  const itens = useMemo<Opcao[]>(
    () => (vazio !== undefined ? [{ valor: "", rotulo: vazio }, ...opcoes] : opcoes),
    [vazio, opcoes],
  );
  const indiceAtual = itens.findIndex((o) => String(o.valor) === atual);
  const selecionado = indiceAtual >= 0 ? itens[indiceAtual] : undefined;

  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const [pos, setPos] = useState<Posicao | null>(null);

  const abrir = useCallback(
    (destaque?: number) => {
      if (disabled || itens.length === 0) return;
      if (botao.current) setPos(calcularPosicao(botao.current));
      setAtivo(destaque ?? Math.max(0, indiceAtual));
      setAberto(true);
    },
    [disabled, itens.length, indiceAtual],
  );
  const fechar = useCallback(() => setAberto(false), []);

  function escolher(i: number) {
    const o = itens[i];
    setAberto(false);
    botao.current?.focus();
    if (!o) return;
    const novo = String(o.valor);
    if (novo === atual) return;
    setInterno(novo);
    // dispara o onChange do React pelo <select> oculto (evento real, mesmo tipo de antes)
    const sel = nativo.current;
    if (!sel) return;
    sel.value = novo;
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // fecha ao clicar fora; reposiciona ao rolar ou redimensionar
  useEffect(() => {
    if (!aberto) return;
    function fora(e: PointerEvent) {
      const alvo = e.target as Node;
      if (botao.current?.contains(alvo) || lista.current?.contains(alvo)) return;
      setAberto(false);
    }
    function reposicionar(e: Event) {
      if (e.type === "scroll" && lista.current?.contains(e.target as Node)) return;
      if (botao.current) setPos(calcularPosicao(botao.current));
    }
    document.addEventListener("pointerdown", fora);
    window.addEventListener("scroll", reposicionar, true);
    window.addEventListener("resize", reposicionar);
    return () => {
      document.removeEventListener("pointerdown", fora);
      window.removeEventListener("scroll", reposicionar, true);
      window.removeEventListener("resize", reposicionar);
    };
  }, [aberto]);

  // mantém o item em destaque visível na rolagem da lista
  useLayoutEffect(() => {
    if (!aberto || ativo < 0) return;
    document.getElementById(`${id}-op-${ativo}`)?.scrollIntoView({ block: "nearest" });
  }, [aberto, ativo, id]);

  useEffect(() => () => window.clearTimeout(busca.current.timer), []);

  /** Digitar letras pula para o próximo item que começa com elas. */
  function digitar(letra: string) {
    const b = busca.current;
    window.clearTimeout(b.timer);
    b.texto += normalizar(letra);
    b.timer = window.setTimeout(() => (b.texto = ""), 600);
    const inicio = aberto ? ativo : indiceAtual;
    // mesma letra repetida: avança entre os itens com essa inicial
    const repetida = b.texto.length > 1 && [...b.texto].every((c) => c === b.texto[0]);
    const alvo = repetida ? b.texto[0] : b.texto;
    const desde = b.texto.length === 1 || repetida ? inicio + 1 : Math.max(0, inicio);
    for (let k = 0; k < itens.length; k++) {
      const i = (desde + k) % itens.length;
      if (normalizar(itens[i].rotulo).startsWith(alvo)) {
        if (aberto) setAtivo(i);
        else abrir(i);
        return;
      }
    }
  }

  function teclado(e: KeyboardEvent<HTMLButtonElement>) {
    const ultimo = itens.length - 1;
    if (!aberto) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        abrir();
      } else if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        abrir(e.key === "Home" ? 0 : ultimo);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        digitar(e.key);
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (e.altKey) escolher(ativo);
        else setAtivo((i) => Math.min(ultimo, i + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (e.altKey) escolher(ativo);
        else setAtivo((i) => Math.max(0, i - 1));
        break;
      case "Home":
        e.preventDefault();
        setAtivo(0);
        break;
      case "End":
        e.preventDefault();
        setAtivo(ultimo);
        break;
      case "PageDown":
        e.preventDefault();
        setAtivo((i) => Math.min(ultimo, i + 10));
        break;
      case "PageUp":
        e.preventDefault();
        setAtivo((i) => Math.max(0, i - 10));
        break;
      case "Enter":
        e.preventDefault();
        escolher(ativo);
        break;
      case " ":
        e.preventDefault();
        if (busca.current.texto) digitar(" ");
        else escolher(ativo);
        break;
      case "Escape":
        // não deixa o Esc chegar ao modal: fecha só a lista
        e.preventDefault();
        e.stopPropagation();
        fechar();
        break;
      case "Tab":
        fechar();
        break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          digitar(e.key);
        }
    }
  }

  const invalido = resto["aria-invalid"] === true || resto["aria-invalid"] === "true";
  const vazioEscolhido = vazio !== undefined && atual === "";
  let indice = 0;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Rotulo id={id} idRotulo={idRotulo} texto={rotulo} obrigatorio={required} />
      <div className="relative">
        <button
          {...(resto as ComponentProps<"button">)}
          ref={botao}
          id={id}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={aberto}
          aria-controls={idLista}
          aria-activedescendant={aberto && ativo >= 0 ? `${id}-op-${ativo}` : undefined}
          aria-required={required || undefined}
          disabled={disabled}
          onClick={() => (aberto ? fechar() : abrir())}
          onKeyDown={teclado}
          className={cn(
            BASE,
            "flex cursor-pointer items-center text-left disabled:cursor-not-allowed",
            // compacto: para barras de ferramentas (sem moldura até receber foco)
            compacto
              ? "h-8 rounded-lg border-transparent bg-superficie-2 pr-8 pl-2.5 text-xs font-medium hover:border-borda"
              : "h-10 pr-9 pl-3",
            aberto && "border-marca-500/70 shadow-[0_0_0_4px_rgb(109_93_252/0.15)]",
            invalido && "border-rose-500/70 focus:border-rose-500/70 focus:shadow-[0_0_0_4px_rgb(244_63_94/0.15)]",
          )}
        >
          <span className={cn("min-w-0 flex-1 truncate", vazioEscolhido && "text-suave")}>{selecionado?.rotulo ?? ""}</span>
        </button>
        <IconChevronDown
          size={compacto ? 13 : 15}
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 -translate-y-1/2 text-suave transition-transform duration-200",
            compacto ? "right-2.5" : "right-3",
            aberto && "rotate-180",
          )}
        />
        {/* guarda o valor para formulários e dispara o onChange real. Sem `required`:
            o balão nativo do navegador (em inglês) esconderia a validação das telas;
            o obrigatório é indicado no botão (aria-required) e validado por quem usa. */}
        <select
          ref={nativo}
          tabIndex={-1}
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 opacity-0"
          name={name}
          form={form}
          disabled={disabled}
          value={atual}
          onChange={onChange ?? (() => undefined)}
        >
          {itens.map((o) => (
            <option key={String(o.valor)} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
      </div>

      {createPortal(
        <AnimatePresence>
          {aberto && pos && (
            <motion.div
              ref={lista}
              id={idLista}
              role="listbox"
              aria-labelledby={rotulo ? idRotulo : undefined}
              aria-label={rotulo ? undefined : resto["aria-label"]}
              tabIndex={-1}
              data-lenis-prevent
              // não tira o foco do botão ao clicar na lista
              onMouseDown={(e) => e.preventDefault()}
              style={{
                position: "fixed",
                left: pos.left,
                top: pos.top,
                bottom: pos.bottom,
                minWidth: pos.minWidth,
                maxWidth: pos.maxWidth,
                maxHeight: pos.maxHeight,
                transformOrigin: pos.paraCima ? "bottom" : "top",
              }}
              className="z-[70] overflow-y-auto overscroll-contain rounded-xl border border-borda bg-superficie p-1.5 text-sm shadow-xl shadow-black/15 dark:shadow-black/50"
              initial={{ opacity: 0, scale: 0.97, y: pos.paraCima ? 4 : -4 }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: DURACAO.micro, ease: EASE_SAIDA } }}
              exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1, ease: EASE_ENTRADA } }}
            >
              {agrupar(itens).map((b, bi) => (
                <div key={`${b.grupo ?? ""}-${bi}`} role={b.grupo ? "group" : undefined} aria-labelledby={b.grupo ? `${id}-g-${bi}` : undefined}>
                  {b.grupo && (
                    <div id={`${id}-g-${bi}`} role="presentation" className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-suave uppercase">
                      {b.grupo}
                    </div>
                  )}
                  {b.itens.map((o) => {
                    const i = indice++;
                    const marcado = i === indiceAtual;
                    return (
                      <div
                        key={String(o.valor)}
                        id={`${id}-op-${i}`}
                        role="option"
                        aria-selected={marcado}
                        onClick={() => escolher(i)}
                        onPointerMove={() => ativo !== i && setAtivo(i)}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded-lg transition-colors duration-100 select-none",
                          compacto ? "px-2.5 py-1.5 text-xs" : "px-2.5 py-2",
                          i === ativo && "bg-superficie-2",
                          marcado ? "font-medium text-marca-600 dark:text-marca-300" : "text-texto",
                          vazio !== undefined && o.valor === "" && !marcado && "text-suave",
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{o.rotulo}</span>
                        <IconCheck size={14} aria-hidden className={cn("shrink-0", !marcado && "invisible")} />
                      </div>
                    );
                  })}
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

export function AreaTexto({
  rotulo,
  className,
  ...resto
}: ComponentProps<"textarea"> & { rotulo?: string }) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Rotulo id={id} texto={rotulo} obrigatorio={resto.required} />
      <textarea id={id} className={cn(BASE, "min-h-24 resize-y px-3 py-2.5 leading-relaxed placeholder:text-suave/70")} {...resto} />
    </div>
  );
}

/** Campo simples sem ícone (número, data e hora…), no mesmo visual. */
export function Entrada({ rotulo, className, ...resto }: ComponentProps<"input"> & { rotulo?: string }) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Rotulo id={id} texto={rotulo} obrigatorio={resto.required} />
      <input id={id} className={cn(BASE, "h-10 px-3 [color-scheme:inherit] placeholder:text-suave/70")} {...resto} />
    </div>
  );
}
