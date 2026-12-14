import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef } from "react";

import { prefereMenosMovimento } from "@/ui/movimento";

gsap.registerPlugin(useGSAP);

const formato = new Intl.NumberFormat("pt-BR");

/**
 * Número que "conta" até o valor (mudança de valor): quando o contador muda,
 * ele rola do valor antigo para o novo, então a mudança é percebida.
 */
export function NumeroAnimado({ valor, className }: { valor: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const atual = useRef({ v: 0 });

  useGSAP(
    () => {
      gsap.to(atual.current, {
        v: valor,
        duration: prefereMenosMovimento() ? 0 : 1.1,
        ease: "power3.out",
        onUpdate: () => {
          if (ref.current) ref.current.textContent = formato.format(Math.round(atual.current.v));
        },
      });
    },
    { dependencies: [valor] },
  );

  return (
    <span ref={ref} className={className} style={{ fontVariantNumeric: "tabular-nums" }} aria-label={String(valor)}>
      0
    </span>
  );
}
