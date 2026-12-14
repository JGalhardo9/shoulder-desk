/**
 * Cliente da API ShoulderDesk.
 * Em desenvolvimento, "/api" é repassado pelo Vite para http://localhost:8010.
 */

const CHAVE_USUARIO = "shoulderdesk.usuarioId";

/** PROVISÓRIO (até o login da parte 11): usuário escolhido no seletor do topo. */
export function usuarioIdAtual(): string {
  return localStorage.getItem(CHAVE_USUARIO) ?? "2";
}

export function definirUsuarioId(id: string): void {
  localStorage.setItem(CHAVE_USUARIO, id);
}

export class ErroApi extends Error {
  readonly status: number;

  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}

type Parametros = Record<string, string | number | boolean | null | undefined>;

interface Opcoes {
  metodo?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  corpo?: unknown;
  params?: Parametros;
}

/** Transforma o "detail" de erro do FastAPI numa frase legível. */
function mensagemDeErro(status: number, corpo: unknown): string {
  const detail = (corpo as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    // erros de validação: [{ loc: ["body", "nome"], msg: "..." }]
    return detail
      .map((e: { loc?: unknown[]; msg?: string }) => {
        const campo = e.loc?.filter((p) => p !== "body").join(".");
        return campo ? `${campo}: ${e.msg}` : e.msg;
      })
      .join("; ");
  }
  return `Erro ${status} ao falar com o servidor.`;
}

export async function api<T>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const url = new URL(`/api${caminho}`, window.location.origin);
  for (const [chave, valor] of Object.entries(opcoes.params ?? {})) {
    if (valor !== undefined && valor !== null && valor !== "") url.searchParams.set(chave, String(valor));
  }

  const headers: Record<string, string> = { "X-Usuario-Id": usuarioIdAtual() };
  if (opcoes.corpo !== undefined) headers["Content-Type"] = "application/json";

  let resposta: Response;
  try {
    resposta = await fetch(url, {
      method: opcoes.metodo ?? "GET",
      headers,
      body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
    });
  } catch {
    throw new ErroApi(0, "Não foi possível conectar à API. Ela está rodando na porta 8010?");
  }

  if (resposta.status === 204) return undefined as T;
  const corpo: unknown = await resposta.json().catch(() => null);
  if (!resposta.ok) throw new ErroApi(resposta.status, mensagemDeErro(resposta.status, corpo));
  return corpo as T;
}
