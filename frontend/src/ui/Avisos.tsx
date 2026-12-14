/**
 * Avisos (toasts) no canto superior direito. Feedback de toda ação que salva algo:
 * entram pela direita com mola, os de baixo deslizam para o lugar (layout),
 * e uma barrinha mostra quanto tempo falta para sumir. Passar o mouse pausa.
 */
import { IconAlertTriangle, IconCircleCheck, IconInfoCircle, IconX } from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, MOLA } from "@/ui/movimento";

type TipoAviso = "sucesso" | "erro" | "info";

interface Aviso {
  id: number;
  tipo: TipoAviso;
  titulo?: string;
  mensagem: string;
}

const Contexto = createContext<((aviso: Omit<Aviso, "id">) => void) | null>(null);

const ICONES = {
  sucesso: <IconCircleCheck size={18} className="text-emerald-500" />,
  erro: <IconAlertTriangle size={18} className="text-rose-500" />,
  info: <IconInfoCircle size={18} className="text-marca-400" />,
};

let proximoId = 1;

export function AvisosProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);

  const remover = useCallback((id: number) => setAvisos((lista) => lista.filter((a) => a.id !== id)), []);
  const avisar = useCallback((aviso: Omit<Aviso, "id">) => {
    setAvisos((lista) => [...lista.slice(-3), { ...aviso, id: proximoId++ }]);
  }, []);

  return (
    <Contexto.Provider value={avisar}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed top-4 right-4 z-[60] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
      >
        <AnimatePresence initial={false}>
          {avisos.map((a) => (
            <ItemAviso key={a.id} aviso={a} aoFechar={() => remover(a.id)} />
          ))}
        </AnimatePresence>
      </div>
    </Contexto.Provider>
  );
}

function ItemAviso({ aviso, aoFechar }: { aviso: Aviso; aoFechar: () => void }) {
  return (
    <motion.div
      layout
      role={aviso.tipo === "erro" ? "alert" : "status"}
      initial={{ opacity: 0, x: 40, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1, transition: MOLA }}
      exit={{ opacity: 0, x: 24, scale: 0.96, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
      className="group pointer-events-auto relative overflow-hidden rounded-xl border border-borda bg-superficie/95 shadow-xl shadow-black/20 backdrop-blur"
    >
      <div className="flex items-start gap-3 p-3.5 pr-10">
        <span className="mt-0.5">{ICONES[aviso.tipo]}</span>
        <div className="min-w-0 text-sm">
          {aviso.titulo && <p className="font-semibold">{aviso.titulo}</p>}
          <p className={cn(aviso.titulo && "text-suave")}>{aviso.mensagem}</p>
        </div>
      </div>
      <button
        onClick={aoFechar}
        aria-label="Fechar aviso"
        className="absolute top-2.5 right-2.5 rounded-md p-1 text-suave hover:bg-superficie-2 hover:text-texto"
      >
        <IconX size={14} />
      </button>
      {/* tempo restante: some sozinho, mas o usuário vê que vai sumir (pausa com o mouse em cima) */}
      <div
        className={cn(
          "tempo-aviso [animation:encolher_4500ms_linear_forwards] absolute bottom-0 left-0 h-0.5 w-full origin-left group-hover:[animation-play-state:paused]",
          aviso.tipo === "erro" ? "bg-rose-500/70" : aviso.tipo === "sucesso" ? "bg-emerald-500/70" : "bg-marca-500/70",
        )}
        onAnimationEnd={aoFechar}
      />
    </motion.div>
  );
}

export function useAvisos() {
  const avisar = useContext(Contexto);
  if (!avisar) throw new Error("useAvisos precisa estar dentro de <AvisosProvider>.");
  return avisar;
}
