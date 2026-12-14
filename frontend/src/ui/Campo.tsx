import { useId, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/ui/cn";

/** Campo de texto com rótulo, ícone à esquerda e conteúdo à direita (ex.: limpar). */
export function Campo({
  rotulo,
  icone,
  direita,
  erro,
  className,
  ...resto
}: ComponentProps<"input"> & {
  rotulo?: string;
  icone?: ReactNode;
  direita?: ReactNode;
  erro?: string;
}) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {rotulo && (
        <label htmlFor={id} className="text-xs font-medium text-suave">
          {rotulo}
          {resto.required && <span className="ml-0.5 text-marca-400">*</span>}
        </label>
      )}
      <div
        className={cn(
          "group flex h-10 items-center gap-2 rounded-xl border border-borda bg-superficie px-3",
          "transition-[border-color,box-shadow] duration-200",
          "focus-within:border-marca-500/70 focus-within:shadow-[0_0_0_4px_rgb(109_93_252/0.15)]",
          erro && "border-rose-500/60",
        )}
      >
        {icone && <span className="text-suave transition-colors group-focus-within:text-marca-400">{icone}</span>}
        <input
          id={id}
          aria-invalid={erro ? true : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-suave/70"
          {...resto}
        />
        {direita}
      </div>
      {erro && <p className="text-xs text-rose-500">{erro}</p>}
    </div>
  );
}
