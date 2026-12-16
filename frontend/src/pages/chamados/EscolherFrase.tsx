/**
 * "Frase pronta" na caixa de resposta: botão que abre uma lista com o nome e o começo
 * de cada frase (dá para buscar) e, no fim, "Nova frase pronta". Mesmo jeito da lista de status.
 */
import {
  IconChevronDown,
  IconMessage2,
  IconPlus,
  IconSearch,
} from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import type { FrasePronta } from "@/api/tipos";
import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA } from "@/ui/movimento";

export function EscolherFrase({
  frases,
  carregando,
  aoEscolher,
  aoCriar,
}: {
  frases: FrasePronta[];
  carregando?: boolean;
  aoEscolher: (frase: FrasePronta) => void;
  aoCriar: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const caixa = useRef<HTMLDivElement>(null);
  const [lugar, setLugar] = useState({ acima: false, altura: 360 });

  function alternar() {
    if (!aberto && caixa.current) {
      const r = caixa.current.getBoundingClientRect();
      const abaixo = window.innerHeight - r.bottom - 16;
      const acima = r.top - 16;
      const pelaCima = abaixo < 300 && acima > abaixo;
      setLugar({
        acima: pelaCima,
        altura: Math.max(180, Math.min(360, pelaCima ? acima : abaixo)),
      });
      setBusca("");
    }
    setAberto((a) => !a);
  }

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) =>
      !caixa.current?.contains(e.target as Node) && setAberto(false);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const lista = frases.filter(
    (f) =>
      !termo ||
      `${f.nome} ${f.texto}`.toLocaleLowerCase("pt-BR").includes(termo),
  );

  return (
    <div ref={caixa} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-label="Inserir frase pronta"
        onClick={alternar}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-suave transition-colors hover:bg-superficie-2 hover:text-texto",
          aberto && "bg-superficie-2 text-texto",
        )}
      >
        <IconMessage2 size={15} />
        Frase pronta
        {frases.length > 0 && (
          <span className="rounded-full bg-superficie-2 px-1.5 text-[10px] tabular-nums ring-1 ring-borda">
            {frases.length}
          </span>
        )}
        <IconChevronDown
          size={13}
          className={cn(
            "transition-transform duration-200",
            aberto && "rotate-180",
          )}
        />
      </button>

      <AnimatePresence>
        {aberto && (
          <motion.div
            role="listbox"
            aria-label="Frases prontas"
            data-lenis-prevent
            initial={{ opacity: 0, y: lugar.acima ? 6 : -6, scale: 0.98 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: { duration: DURACAO.micro, ease: EASE_SAIDA },
            }}
            exit={{
              opacity: 0,
              y: lugar.acima ? -4 : 4,
              transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
            }}
            style={{ maxHeight: lugar.altura }}
            className={cn(
              "absolute left-0 z-30 flex w-80 flex-col overflow-hidden rounded-xl border border-borda bg-superficie shadow-xl",
              lugar.acima
                ? "bottom-full mb-2 origin-bottom-left"
                : "top-full mt-2 origin-top-left",
            )}
          >
            {frases.length > 5 && (
              <div className="flex items-center gap-2 border-b border-borda px-3">
                <IconSearch size={14} className="text-suave" />
                <input
                  autoFocus
                  value={busca}
                  onChange={(e) => setBusca(e.currentTarget.value)}
                  placeholder="Buscar frase"
                  className="h-9 flex-1 bg-transparent text-sm outline-none placeholder:text-suave/70"
                />
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
              <p className="px-2 pt-1 pb-1 text-[10px] font-semibold tracking-wider text-suave uppercase">
                Suas frases
              </p>
              {carregando ? (
                <p className="px-2 py-3 text-sm text-suave">Carregando…</p>
              ) : lista.length === 0 ? (
                <p className="px-2 py-3 text-sm text-suave">
                  {frases.length
                    ? "Nenhuma frase com esse texto."
                    : "Você ainda não tem frases prontas."}
                </p>
              ) : (
                lista.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => {
                      aoEscolher(f);
                      setAberto(false);
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-superficie-2"
                  >
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-marca-500/12 text-marca-500">
                      <IconMessage2 size={13} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {f.nome}
                      </span>
                      <span className="line-clamp-2 text-xs text-suave">
                        {f.texto}
                      </span>
                    </span>
                    <span className="mt-0.5 shrink-0 text-[11px] text-marca-500 opacity-0 transition-opacity group-hover:opacity-100">
                      Inserir
                    </span>
                  </button>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setAberto(false);
                aoCriar();
              }}
              className="flex items-center gap-2 border-t border-borda px-3.5 py-2.5 text-left text-sm font-medium text-marca-600 transition-colors hover:bg-superficie-2 dark:text-marca-300"
            >
              <IconPlus size={15} />
              Nova frase pronta
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
