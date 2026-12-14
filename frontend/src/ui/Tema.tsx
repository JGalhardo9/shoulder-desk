import { createContext, useContext, useState, type ReactNode } from "react";

type Tema = "escuro" | "claro";
const CHAVE = "shoulderdesk.tema";

const Contexto = createContext<{ tema: Tema; alternar: () => void } | null>(null);

/** Tema claro/escuro. O index.html já aplica a classe antes de pintar (sem piscar). */
export function TemaProvider({ children }: { children: ReactNode }) {
  const [tema, setTema] = useState<Tema>(() =>
    document.documentElement.classList.contains("dark") ? "escuro" : "claro",
  );

  function alternar() {
    const novo: Tema = tema === "escuro" ? "claro" : "escuro";
    const aplicar = () => {
      document.documentElement.classList.toggle("dark", novo === "escuro");
      localStorage.setItem(CHAVE, novo);
      setTema(novo);
    };
    // troca com um cross-fade suave onde o navegador suporta (View Transitions)
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      doc.startViewTransition(aplicar);
    } else {
      aplicar();
    }
  }

  return <Contexto.Provider value={{ tema, alternar }}>{children}</Contexto.Provider>;
}

export function useTema() {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useTema precisa estar dentro de <TemaProvider>.");
  return valor;
}
