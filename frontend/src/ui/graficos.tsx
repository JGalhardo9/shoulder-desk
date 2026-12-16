/**
 * Gráficos do dashboard, em HTML/SVG puro (sem biblioteca).
 *
 * Regras seguidas (guia de visualização de dados):
 * - Cor pelo papel: série única = uma cor só (--serie-1); duas séries = --serie-1 e --serie-2,
 *   sempre nessa ordem. As duas passam no teste de daltonismo nos dois temas
 *   (o laranja no tema claro tem contraste < 3:1, por isso há legenda, dica e "ver tabela").
 * - Marcas finas: barra de até 24 px, ponta arredondada de 4 px, quadrada na base;
 *   2 px de vão entre barras vizinhas; grade de 1 px, discreta.
 * - Texto nunca na cor da série: valores e rótulos usam as cores de texto.
 * - Toda marca tem dica ao passar o mouse; a área de toque é maior que a marca.
 */
import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { cn } from "@/ui/cn";
import { MOLA } from "@/ui/movimento";

const fmt = new Intl.NumberFormat("pt-BR");

/** Teto "redondo" para o eixo (0, 5, 10, 20, 50, 100…) e os traços da grade. */
function escala(maximo: number, tracos = 4): number[] {
  if (maximo <= 0) return [0, 1];
  const bruto = maximo / tracos;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto) ?? bruto;
  const passoInteiro = Math.max(1, Math.ceil(passo));
  const topo = Math.ceil(maximo / passoInteiro) * passoInteiro;
  return Array.from({ length: topo / passoInteiro + 1 }, (_, i) => i * passoInteiro);
}

/* ---------------------------------------------------------------------
   Barras horizontais (uma série): status, prioridade, equipe, assuntos
   --------------------------------------------------------------------- */

export interface Barra {
  chave: string | number;
  rotulo: string;
  valor: number;
  /** marcador antes do rótulo (ex.: cor da prioridade) — identidade com texto, nunca só cor */
  marcador?: string | null;
  /** ao clicar, vai para a lista filtrada */
  aoClicar?: () => void;
}

export function BarrasHorizontais({ barras, total, vazio }: { barras: Barra[]; total: number; vazio: string }) {
  const maior = Math.max(1, ...barras.map((b) => b.valor));
  if (barras.length === 0) return <p className="py-8 text-center text-sm text-suave">{vazio}</p>;
  return (
    <ul className="flex flex-col gap-0.5">
      {barras.map((b, i) => {
        const pct = total ? Math.round((b.valor / total) * 100) : 0;
        const Conteudo = (
          <>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                {b.marcador && <span className="size-2 shrink-0 rounded-full" style={{ background: b.marcador }} />}
                <span className="truncate">{b.rotulo}</span>
              </span>
              <span className="shrink-0 font-medium tabular-nums">
                {fmt.format(b.valor)}
                <span className="ml-1.5 text-xs font-normal text-suave">{pct}%</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-grade">
              <motion.div
                className="h-full rounded-full bg-serie-1"
                initial={{ width: 0 }}
                animate={{ width: `${(b.valor / maior) * 100}%` }}
                transition={{ ...MOLA, delay: 0.15 + i * 0.05 }}
              />
            </div>
          </>
        );
        const classe = "block w-full rounded-lg px-2 py-2 text-left transition-colors hover:bg-superficie-2";
        return (
          <li key={b.chave} title={`${b.rotulo}: ${fmt.format(b.valor)} (${pct}%)`} className="-mx-2">
            {b.aoClicar ? (
              <button type="button" onClick={b.aoClicar} className={classe}>
                {Conteudo}
              </button>
            ) : (
              <div className={classe}>{Conteudo}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------------------------------------------------------------
   Colunas agrupadas (duas séries por período): criados × finalizados
   --------------------------------------------------------------------- */

export interface Serie {
  nome: string;
  /** var(--serie-1) / var(--serie-2): ordem fixa, nunca trocar pela posição */
  cor: string;
}

export interface Grupo {
  chave: string;
  rotulo: string; // eixo (ex.: "dez")
  rotuloLongo: string; // dica e tabela (ex.: "dezembro de 2026")
  valores: number[]; // na ordem das séries
}

export function Legenda({ series }: { series: Serie[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-suave">
      {series.map((s) => (
        <li key={s.nome} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px]" style={{ background: s.cor }} />
          {s.nome}
        </li>
      ))}
    </ul>
  );
}

const ALTURA = 220; // área das colunas, em px
const EIXO = 36; // largura do eixo y + margem, em px

/** Dica ao lado do mês apontado: à direita dele na 1ª metade, à esquerda na 2ª (nunca sai do cartão). */
function posicaoDica(indice: number, total: number) {
  const centro = (indice + 0.5) / total;
  return centro <= 0.5
    ? { left: `calc(${EIXO}px + (100% - ${EIXO}px) * ${centro} + 16px)` }
    : { right: `calc((100% - ${EIXO}px) * ${1 - centro} + 16px)` };
}

export function ColunasAgrupadas({ series, grupos }: { series: Serie[]; grupos: Grupo[] }) {
  const [ativo, setAtivo] = useState<string | null>(null);
  const tracos = escala(Math.max(0, ...grupos.flatMap((g) => g.valores)));
  const topo = tracos.at(-1)!;
  const grupoAtivo = grupos.find((g) => g.chave === ativo);

  return (
    <div className="relative pt-3">
      <div className="flex">
        {/* eixo y: números redondos */}
        <div className="relative mr-2 w-7 shrink-0 text-right text-[11px] text-suave tabular-nums" style={{ height: ALTURA }} aria-hidden>
          {tracos.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / topo) * 100}%` }}>
              {fmt.format(t)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height: ALTURA }}>
            {/* grade: linhas de 1 px, contínuas e discretas */}
            {tracos.map((t) => (
              <div key={t} aria-hidden className="absolute inset-x-0 h-px bg-grade" style={{ bottom: `${(t / topo) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex">
              {grupos.map((g, gi) => (
                <div
                  key={g.chave}
                  // área de toque = a faixa inteira do mês (maior que as barras)
                  onMouseEnter={() => setAtivo(g.chave)}
                  onMouseLeave={() => setAtivo(null)}
                  onFocus={() => setAtivo(g.chave)}
                  onBlur={() => setAtivo(null)}
                  tabIndex={0}
                  aria-label={`${g.rotuloLongo}: ${series.map((s, i) => `${s.nome} ${g.valores[i]}`).join(", ")}`}
                  className={cn("relative flex flex-1 items-end justify-center gap-[2px] rounded-t-md outline-none transition-colors", ativo === g.chave && "bg-superficie-2/70")}
                >
                  {series.map((s, si) => (
                    <motion.div
                      key={s.nome}
                      className="w-full max-w-3 rounded-t-[4px]"
                      style={{ background: s.cor, opacity: ativo && ativo !== g.chave ? 0.45 : 1 }}
                      initial={{ height: 0 }}
                      animate={{ height: `${(g.valores[si] / topo) * 100}%` }}
                      transition={{ ...MOLA, delay: 0.1 + gi * 0.03 }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
          {/* eixo x */}
          <div className="mt-2 flex text-[11px] text-suave" aria-hidden>
            {grupos.map((g) => (
              <span key={g.chave} className={cn("flex-1 text-center capitalize", ativo === g.chave && "font-medium text-texto")}>
                {g.rotulo}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* dica do mês apontado */}
      <AnimatePresence>
        {grupoAtivo && (
          <motion.div
            key={grupoAtivo.chave}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className="pointer-events-none absolute top-0 z-10 min-w-40 rounded-xl border border-borda bg-superficie px-3 py-2.5 text-xs shadow-xl shadow-black/20"
            style={posicaoDica(grupos.indexOf(grupoAtivo), grupos.length)}
          >
            <p className="mb-1.5 font-medium capitalize">{grupoAtivo.rotuloLongo}</p>
            {series.map((s, i) => (
              <p key={s.nome} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-suave">
                  <span className="size-2 rounded-[2px]" style={{ background: s.cor }} />
                  {s.nome}
                </span>
                <span className="font-medium tabular-nums">{fmt.format(grupoAtivo.valores[i])}</span>
              </p>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A mesma informação em tabela (acessível e sem depender de cor). */
export function TabelaGrupos({ series, grupos }: { series: Serie[]; grupos: Grupo[] }) {
  return (
    <div className="max-h-64 overflow-y-auto" data-lenis-prevent>
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-superficie text-xs text-suave">
          <tr>
            <th className="py-2 text-left font-medium">Mês</th>
            {series.map((s) => (
              <th key={s.nome} className="py-2 text-right font-medium">
                {s.nome}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...grupos].reverse().map((g) => (
            <tr key={g.chave} className="border-t border-borda">
              <td className="py-2 capitalize">{g.rotuloLongo}</td>
              {g.valores.map((v, i) => (
                <td key={i} className="py-2 text-right tabular-nums">
                  {fmt.format(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------------------------------------------------------------
   Indicador (número em destaque com variação)
   --------------------------------------------------------------------- */

export function Variacao({ atual, anterior, subirEhBom }: { atual: number; anterior: number; subirEhBom: boolean | null }) {
  if (anterior === 0 && atual === 0) return <span className="text-xs text-suave">sem movimento</span>;
  if (anterior === 0) return <span className="text-xs text-suave">sem base para comparar</span>;
  const pct = Math.round(((atual - anterior) / anterior) * 100);
  const sinal = pct > 0 ? "+" : pct < 0 ? "−" : "±";
  const bom = subirEhBom === null || pct === 0 ? null : (pct > 0) === subirEhBom;
  return (
    <span className={cn("text-xs font-medium tabular-nums", bom === null ? "text-suave" : bom ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
      {pct > 0 ? "▲" : pct < 0 ? "▼" : "■"} {sinal}
      {Math.abs(pct)}% <span className="font-normal text-suave">vs 30 dias anteriores</span>
    </span>
  );
}

export function Indicador({ rotulo, valor, detalhe, icone }: { rotulo: string; valor: ReactNode; detalhe?: ReactNode; icone?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5 text-xs font-medium text-suave">
        {icone}
        {rotulo}
      </span>
      <span className="text-2xl font-semibold tracking-tight tabular-nums">{valor}</span>
      {detalhe}
    </div>
  );
}
