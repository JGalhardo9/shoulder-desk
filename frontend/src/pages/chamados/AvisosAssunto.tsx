/** Avisos do assunto escolhido: chamados repetidos e orientação cadastrada no assunto. */
import { IconInfoCircle } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import type { ReactNode } from "react";

import { api } from "@/api/client";
import type { ItemCatalogo, Repeticao } from "@/api/tipos";
import { cn } from "@/ui/cn";

export function Aviso({
  icone,
  tom,
  children,
}: {
  icone: ReactNode;
  tom: "info" | "atencao";
  children: ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0 }}
      className={cn(
        "flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-sm",
        tom === "info"
          ? "bg-sky-500/10 text-sky-800 dark:text-sky-200"
          : "bg-amber-500/10 text-amber-800 dark:text-amber-200",
      )}
    >
      <span className="mt-px shrink-0">{icone}</span>
      <div>{children}</div>
    </motion.div>
  );
}

export function AvisoRepeticao({ item }: { item: ItemCatalogo }) {
  const consulta = useQuery({
    queryKey: ["catalogo", item.id, "repeticao"],
    queryFn: () => api<Repeticao>(`/catalogo/${item.id}/repeticao`),
  });
  const r = consulta.data;
  if (!r || (r.abertos === 0 && r.finalizados_recentes === 0)) return null;
  const plural = (n: number, um: string, varios: string) =>
    `${n} ${n === 1 ? um : varios}`;
  return (
    <Aviso icone={<IconInfoCircle size={18} />} tom="info">
      {r.abertos > 0 && (
        <p>
          Você já possui{" "}
          {plural(r.abertos, "chamado aberto", "chamados abertos")} com este
          mesmo assunto.
        </p>
      )}
      {r.finalizados_recentes > 0 && (
        <p>
          Você possui {plural(r.finalizados_recentes, "chamado", "chamados")}{" "}
          deste mesmo assunto{" "}
          {r.finalizados_recentes === 1 ? "finalizado" : "finalizados"} nos
          últimos {r.dias} dias.
        </p>
      )}
    </Aviso>
  );
}
