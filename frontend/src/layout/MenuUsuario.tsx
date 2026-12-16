import { IconCheck, IconLogout, IconSelector } from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { NOME_PERFIL } from "@/api/tipos";
import {
  USUARIOS_TESTE,
  useNomesTeste,
  useUsuario,
} from "@/auth/UsuarioContexto";
import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, MOLA } from "@/ui/movimento";

export function Avatar({
  nome,
  className,
}: {
  nome: string;
  className?: string;
}) {
  const iniciais = nome
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-marca-400 to-fuchsia-500 text-[11px] font-semibold text-white ring-2 ring-superficie",
        className,
      )}
    >
      {iniciais}
    </span>
  );
}

/**
 * Menu do usuário: "Sair" no Okta; no modo dev, troca entre os usuários de teste. Transformação a partir da origem:
 * o menu cresce do canto do botão que o abriu, então fica claro de onde veio.
 */
export function MenuUsuario() {
  const nomeTeste = useNomesTeste();
  const { usuario, trocarUsuario, modo, sair } = useUsuario();
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const itens = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!aberto) return;
    function fora(e: MouseEvent) {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener("mousedown", fora);
    setTimeout(() => itens.current[0]?.focus(), 20);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  function teclado(e: KeyboardEvent) {
    if (e.key === "Escape") setAberto(false);
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const lista = itens.current.filter(Boolean) as HTMLButtonElement[];
    const i = lista.indexOf(document.activeElement as HTMLButtonElement);
    const prox =
      e.key === "ArrowDown"
        ? (i + 1) % lista.length
        : (i - 1 + lista.length) % lista.length;
    lista[prox]?.focus();
  }

  if (!usuario) return null;

  return (
    <div ref={raiz} className="relative" onKeyDown={teclado}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
        className="flex items-center gap-2.5 rounded-xl py-1 pr-2 pl-1 transition-colors hover:bg-superficie-2"
      >
        <Avatar nome={usuario.nome} />
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-medium">{usuario.nome}</span>
          <span className="block text-[11px] text-suave">
            {NOME_PERFIL[usuario.perfil]}
          </span>
        </span>
        <IconSelector size={14} className="text-suave" />
      </button>

      <AnimatePresence>
        {aberto && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, scale: 0.92, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: MOLA }}
            exit={{
              opacity: 0,
              scale: 0.96,
              y: -4,
              transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
            }}
            style={{ transformOrigin: "top right" }}
            className="absolute top-full right-0 z-50 mt-2 w-64 rounded-2xl border border-borda bg-superficie/95 p-1.5 shadow-2xl shadow-black/30 backdrop-blur-xl"
          >
            {modo === "okta" ? (
              <>
                <p className="truncate px-2.5 pt-1.5 pb-2 text-xs text-suave">
                  {usuario.email}
                </p>
                <button
                  ref={(el) => {
                    itens.current[0] = el;
                  }}
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    setAberto(false);
                    sair();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm outline-none transition-colors hover:bg-superficie-2 focus-visible:bg-superficie-2"
                >
                  <IconLogout size={16} className="text-suave" />
                  Sair
                </button>
              </>
            ) : (
              <>
                <p className="px-2.5 pt-1.5 pb-2 text-[11px] text-suave">
                  Trocar perfil (demonstração)
                </p>
                {USUARIOS_TESTE.map((u, i) => {
                  const atual = String(usuario.id) === u.id;
                  const nome = nomeTeste(u.id, u.rotulo);
                  return (
                    <motion.button
                      key={u.id}
                      ref={(el) => {
                        itens.current[i] = el;
                      }}
                      role="menuitemradio"
                      aria-checked={atual}
                      type="button"
                      initial={{ opacity: 0, x: -6 }}
                      animate={{
                        opacity: 1,
                        x: 0,
                        transition: { delay: 0.03 * i + 0.04 },
                      }}
                      onClick={() => {
                        setAberto(false);
                        if (!atual) trocarUsuario(u.id);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm outline-none transition-colors hover:bg-superficie-2 focus-visible:bg-superficie-2"
                    >
                      <Avatar nome={nome} className="size-7 text-[10px]" />
                      <span className="flex-1">{nome}</span>
                      {atual && (
                        <IconCheck size={16} className="text-marca-400" />
                      )}
                    </motion.button>
                  );
                })}
                <div className="my-1.5 border-t border-borda" />
                <button
                  ref={(el) => {
                    itens.current[USUARIOS_TESTE.length] = el;
                  }}
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    setAberto(false);
                    sair();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm outline-none transition-colors hover:bg-superficie-2 focus-visible:bg-superficie-2"
                >
                  <IconLogout size={16} className="text-suave" />
                  Sair
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
