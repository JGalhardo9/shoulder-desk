import { useEffect, useState } from "react";

/** Devolve o valor só depois que ele para de mudar por `ms` (ex.: busca ao digitar). */
export function useValorAtrasado<T>(valor: T, ms: number): T {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), ms);
    return () => clearTimeout(t);
  }, [valor, ms]);
  return atrasado;
}
