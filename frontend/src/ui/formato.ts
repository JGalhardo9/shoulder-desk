/** Formatação de datas e tamanhos (pt-BR, horário local do navegador). */

const dataHora = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const relativo = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

export function formatarDataHora(iso: string | null | undefined): string {
  return iso ? dataHora.format(new Date(iso)) : "—";
}

/** "há 5 minutos", "ontem", "há 3 dias"… */
export function tempoRelativo(iso: string, agora = Date.now()): string {
  const seg = Math.round((new Date(iso).getTime() - agora) / 1000);
  const abs = Math.abs(seg);
  if (abs < 45) return "agora";
  if (abs < 3600) return relativo.format(Math.round(seg / 60), "minute");
  if (abs < 86_400) return relativo.format(Math.round(seg / 3600), "hour");
  if (abs < 30 * 86_400) return relativo.format(Math.round(seg / 86_400), "day");
  return dataHora.format(new Date(iso));
}

export function formatarBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 ** 2).toFixed(1).replace(".", ",")} MB`;
}

export function formatarMinutos(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? ` ${m}min` : ""}` : `${m}min`;
}

/** Converte o valor de um <input type="datetime-local"> para ISO (UTC). */
export function localParaIso(valor: string): string | null {
  return valor ? new Date(valor).toISOString() : null;
}
