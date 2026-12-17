import { IconX } from "@tabler/icons-react";
import { useLenis } from "lenis/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { BotaoIcone } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA } from "@/ui/movimento";

const FOCAVEIS = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';

/**
 * Janela sobreposta. Overlay + staging: o fundo escurece e desfoca para pôr o
 * foco no conteúdo; o painel cresce a partir de 96 % (não "pula" na tela).
 * Esc fecha, o foco fica preso dentro e volta para onde estava ao fechar.
 */
const LARGURAS = { md: "max-w-md", lg: "max-w-2xl", xl: "max-w-5xl", tela: "max-w-[min(96vw,92rem)]" } as const;

export function Modal({
  aberto,
  aoFechar,
  titulo,
  largura = "md",
  rodape,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  /** md = confirmações e formulários curtos; xl = formulários grandes; tela = quase a janela toda (ex.: criar chamado) */
  largura?: keyof typeof LARGURAS;
  /** Fica fixo embaixo enquanto o conteúdo rola (botões de ação). */
  rodape?: ReactNode;
  children: ReactNode;
}) {
  const idTitulo = useId();
  const painel = useRef<HTMLDivElement>(null);
  const lenis = useLenis();
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;

  useEffect(() => {
    if (!aberto) return;
    const anterior = document.activeElement as HTMLElement | null;
    lenis?.stop(); // a página de trás não rola com o modal aberto
    document.body.style.overflow = "hidden";

    // foca o campo marcado com data-autofocus (ou o primeiro focável)
    const t = setTimeout(() => {
      const alvo =
        painel.current?.querySelector<HTMLElement>("[data-autofocus]") ??
        painel.current?.querySelector<HTMLElement>(FOCAVEIS);
      alvo?.focus();
    }, 30);

    function teclado(e: KeyboardEvent) {
      if (e.key === "Escape") fechar.current();
      if (e.key !== "Tab" || !painel.current) return;
      const itens = [...painel.current.querySelectorAll<HTMLElement>(FOCAVEIS)];
      if (itens.length === 0) return;
      const [primeiro, ultimo] = [itens[0], itens[itens.length - 1]];
      if (e.shiftKey && document.activeElement === primeiro) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro.focus();
      }
    }
    document.addEventListener("keydown", teclado);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", teclado);
      document.body.style.overflow = "";
      lenis?.start();
      anterior?.focus();
    };
  }, [aberto, lenis]);

  return createPortal(
    <AnimatePresence>
      {aberto && (
        <div className={cn("fixed inset-0 z-50 flex items-start justify-center p-4", largura === "md" ? "pt-[12vh]" : largura === "tela" ? "p-2 sm:p-4 sm:pt-[3vh]" : "pt-[5vh]")}>
          <motion.div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: DURACAO.base, ease: EASE_SAIDA } }}
            exit={{ opacity: 0, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
            onClick={aoFechar}
          />
          <motion.div
            ref={painel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={idTitulo}
            className={cn(
              "relative flex w-full flex-col overflow-hidden rounded-2xl border border-borda bg-superficie shadow-2xl shadow-black/40",
              largura === "tela" ? "max-h-[94dvh]" : "max-h-[90dvh]",
              LARGURAS[largura],
            )}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: MOLA }}
            exit={{ opacity: 0, scale: 0.97, y: 6, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-borda px-4 py-4 sm:px-5">
              <h2 id={idTitulo} className="text-base font-semibold">
                {titulo}
              </h2>
              <BotaoIcone rotulo="Fechar" onClick={aoFechar} className="-mr-2 size-8">
                <IconX size={16} />
              </BotaoIcone>
            </div>
            {/* data-lenis-prevent: a rolagem suave da página não "rouba" a rolagem do modal */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6" data-lenis-prevent>
              {children}
            </div>
            {rodape && <div className="flex shrink-0 items-center justify-end gap-3 border-t border-borda px-4 py-3.5 sm:px-5">{rodape}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
