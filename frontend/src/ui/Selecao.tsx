import { IconChevronDown } from "@tabler/icons-react";
import { useId, type ComponentProps } from "react";

import { cn } from "@/ui/cn";

const BASE =
  "w-full rounded-xl border border-borda bg-superficie text-sm outline-none transition-[border-color,box-shadow] duration-200 " +
  "focus:border-marca-500/70 focus:shadow-[0_0_0_4px_rgb(109_93_252/0.15)] disabled:opacity-50";

function Rotulo({ id, texto, obrigatorio }: { id: string; texto?: string; obrigatorio?: boolean }) {
  if (!texto) return null;
  return (
    <label htmlFor={id} className="text-xs font-medium text-suave">
      {texto}
      {obrigatorio && <span className="ml-0.5 text-marca-400">*</span>}
    </label>
  );
}

export interface Opcao {
  valor: string | number;
  rotulo: string;
  /** opções seguidas com o mesmo grupo ficam juntas sob um título (<optgroup>) */
  grupo?: string;
}

function agrupar(opcoes: Opcao[]): { grupo?: string; itens: Opcao[] }[] {
  const blocos: { grupo?: string; itens: Opcao[] }[] = [];
  for (const o of opcoes) {
    const ultimo = blocos.at(-1);
    if (ultimo && ultimo.grupo === o.grupo) ultimo.itens.push(o);
    else blocos.push({ grupo: o.grupo, itens: [o] });
  }
  return blocos;
}

const opcao = (o: Opcao) => (
  <option key={o.valor} value={o.valor}>
    {o.rotulo}
  </option>
);

/**
 * Lista de escolha. Usa o <select> nativo de propósito: funciona com teclado,
 * leitor de tela e celular sem esforço; só o visual é nosso.
 */
export function Selecao({
  rotulo,
  opcoes,
  vazio,
  compacto,
  className,
  ...resto
}: Omit<ComponentProps<"select">, "children"> & { rotulo?: string; opcoes: Opcao[]; vazio?: string; compacto?: boolean }) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Rotulo id={id} texto={rotulo} obrigatorio={resto.required} />
      <div className="relative">
        <select
          id={id}
          className={cn(
            BASE,
            "cursor-pointer appearance-none",
            // compacto: para barras de ferramentas (sem moldura até receber foco)
            compacto ? "h-8 rounded-lg border-transparent bg-superficie-2 pr-8 pl-2.5 text-xs font-medium hover:border-borda" : "h-10 pr-9 pl-3",
          )}
          {...resto}
        >
          {vazio !== undefined && <option value="">{vazio}</option>}
          {agrupar(opcoes).map((b, i) =>
            b.grupo ? (
              <optgroup key={`${b.grupo}-${i}`} label={b.grupo}>
                {b.itens.map(opcao)}
              </optgroup>
            ) : (
              b.itens.map(opcao)
            ),
          )}
        </select>
        <IconChevronDown size={compacto ? 13 : 15} className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 text-suave", compacto ? "right-2.5" : "right-3")} />
      </div>
    </div>
  );
}

export function AreaTexto({
  rotulo,
  className,
  ...resto
}: ComponentProps<"textarea"> & { rotulo?: string }) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Rotulo id={id} texto={rotulo} obrigatorio={resto.required} />
      <textarea id={id} className={cn(BASE, "min-h-24 resize-y px-3 py-2.5 leading-relaxed placeholder:text-suave/70")} {...resto} />
    </div>
  );
}

/** Campo simples sem ícone (número, data e hora…), no mesmo visual. */
export function Entrada({ rotulo, className, ...resto }: ComponentProps<"input"> & { rotulo?: string }) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Rotulo id={id} texto={rotulo} obrigatorio={resto.required} />
      <input id={id} className={cn(BASE, "h-10 px-3 [color-scheme:inherit] placeholder:text-suave/70")} {...resto} />
    </div>
  );
}
