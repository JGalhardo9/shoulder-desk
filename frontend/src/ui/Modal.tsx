import { IconX } from "@tabler/icons-react";
import { useLenis } from "lenis/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { BotaoIcone } from "@/ui/Botao";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA } from "@/ui/movimento";

const FOCAVEIS = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])';

/**
 * Janela sobreposta. Overlay + staging: o fundo escurece e desfoca para pôr o
 * foco no conteúdo; o painel cresce a partir de 96 % (não "pula" na tela).
 * Esc fecha, o foco fica preso dentro e volta para onde estava ao fechar.
 */
export function Modal({
  aberto,
  aoFechar,
  titulo,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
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
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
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
            className="relative w-full max-w-md overflow-hidden rounded-2xl border border-borda bg-superficie shadow-2xl shadow-black/40"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: MOLA }}
            exit={{ opacity: 0, scale: 0.97, y: 6, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
          >
            <div className="flex items-center justify-between border-b border-borda px-5 py-4">
              <h2 id={idTitulo} className="text-base font-semibold">
                {titulo}
              </h2>
              <BotaoIcone rotulo="Fechar" onClick={aoFechar} className="-mr-2 size-8">
                <IconX size={16} />
              </BotaoIcone>
            </div>
            <div className="p-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
