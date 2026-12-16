/**
 * Escolha do status na caixa de resposta: um botão no jeito do selo de status
 * que abre uma lista agrupada por situação (Aberto, Pausado, Finalizado, Cancelado).
 */
import { IconCheck, IconChevronDown, IconX } from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import {
  NOME_SITUACAO,
  type Situacao,
  type StatusCadastro,
  type StatusRef,
} from "@/api/tipos";
import { TOM_SITUACAO } from "@/pages/chamados/visual";
import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA } from "@/ui/movimento";

const ORDEM: Situacao[] = ["A", "P", "F", "C"];

export function EscolherStatus({
  atual,
  opcoes,
  valor,
  aoMudar,
  obrigatorio = false,
}: {
  atual: StatusRef;
  opcoes: StatusCadastro[];
  valor: string;
  aoMudar: (id: string) => void;
  /** sem escolha, pede o status em vez de mostrar o atual */
  obrigatorio?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  // abre para o lado com mais espaço na tela e nunca passa da borda
  const [lugar, setLugar] = useState({ acima: false, altura: 384 });

  function alternar() {
    if (!aberto && caixa.current) {
      const r = caixa.current.getBoundingClientRect();
      const abaixo = window.innerHeight - r.bottom - 16;
      const acima = r.top - 16;
      const pelaCima = abaixo < 320 && acima > abaixo;
      setLugar({
        acima: pelaCima,
        altura: Math.max(160, Math.min(384, pelaCima ? acima : abaixo)),
      });
    }
    setAberto((a) => !a);
  }
  const escolhido = opcoes.find((s) => String(s.id) === valor);
  const mostrado = escolhido ?? atual;
  const { classe, Icone } = TOM_SITUACAO[mostrado.situacao];
  const pedindo = obrigatorio && !escolhido;

  // fecha ao clicar fora ou com Esc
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

  function escolher(id: string) {
    aoMudar(id);
    setAberto(false);
  }

  const grupos = ORDEM.map((sit) => ({
    sit,
    itens: opcoes.filter((s) => s.situacao === sit),
  })).filter((g) => g.itens.length > 0);

  return (
    <div ref={caixa} className="relative">
      <div className="flex items-center">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={aberto}
          onClick={alternar}
          title={
            escolhido
              ? "Status ao enviar"
              : pedindo
                ? "Obrigatório: escolha em que status o chamado fica"
                : "Status atual. Clique para mudar"
          }
          className={cn(
            "inline-flex h-8 max-w-64 items-center gap-1.5 rounded-lg pr-2 pl-2.5 text-xs font-medium ring-1 transition-colors ring-inset",
            escolhido
              ? classe
              : pedindo
                ? "bg-amber-500/10 text-amber-700 ring-amber-500/40 hover:bg-amber-500/15 dark:text-amber-300"
                : "text-suave ring-borda hover:bg-superficie-2 hover:text-texto",
          )}
        >
          {escolhido ? (
            <Icone size={14} className="shrink-0" />
          ) : (
            !pedindo && (
              <span className="shrink-0 text-[11px] font-normal">Status:</span>
            )
          )}
          <span className="truncate">
            {pedindo ? "Escolha o status" : mostrado.nome}
          </span>
          <IconChevronDown
            size={13}
            className={cn(
              "shrink-0 transition-transform duration-200",
              aberto && "rotate-180",
            )}
          />
        </button>
        {escolhido && (
          <button
            type="button"
            onClick={() => aoMudar("")}
            title="Limpar a escolha"
            aria-label="Limpar a escolha"
            className="ml-1 grid size-7 place-items-center rounded-md text-suave hover:bg-superficie-2 hover:text-texto"
          >
            <IconX size={13} />
          </button>
        )}
      </div>

      <AnimatePresence>
        {aberto && (
          <motion.div
            role="listbox"
            aria-label="Mudar status"
            // a lista rola sozinha: sem isso a rolagem suave da página (Lenis) captura a roda do mouse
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
              "absolute right-0 z-30 w-64 overflow-y-auto overscroll-contain rounded-xl border border-borda bg-superficie p-1.5 shadow-xl",
              lugar.acima
                ? "bottom-full mb-2 origin-bottom-right"
                : "top-full mt-2 origin-top-right",
            )}
          >
            {grupos.map(({ sit, itens }) => {
              const tom = TOM_SITUACAO[sit];
              return (
                <div
                  key={sit}
                  className="border-t border-borda py-1 first-of-type:border-t-0"
                >
                  <p className="px-2 pt-1 pb-0.5 text-[10px] font-semibold tracking-wider text-suave uppercase">
                    {NOME_SITUACAO[sit]}
                  </p>
                  {itens.map((s) => {
                    const marcado = String(s.id) === valor;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="option"
                        aria-selected={marcado}
                        onClick={() => escolher(String(s.id))}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-superficie-2",
                          marcado && "bg-superficie-2 font-medium",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-5 shrink-0 place-items-center rounded-md ring-1 ring-inset",
                            tom.classe,
                          )}
                        >
                          <tom.Icone size={12} />
                        </span>
                        <span className="flex-1 truncate">{s.nome}</span>
                        {s.id === atual.id && (
                          <span className="text-[11px] text-suave">manter</span>
                        )}
                        {marcado && (
                          <IconCheck size={14} className="text-marca-500" />
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
