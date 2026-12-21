/**
 * Cliente da API ShoulderDesk.
 * Em desenvolvimento, "/api" é repassado pelo Vite para http://localhost:8010.
 */

import { entrar, modoLogin, tokenAtual } from "@/auth/login";

const CHAVE_USUARIO = "shoulderdesk.usuarioId";

/** Só no modo dev: usuário de teste escolhido no seletor do topo. Padrão: solicitante (Loja Teste 01), como quem entra pela primeira vez. */
// Cada aba guarda o seu perfil (sessionStorage): dá para ter Operador numa aba e Admin noutra
// sem uma trocar a outra. O localStorage só lembra a última escolha para abas novas.
export function usuarioIdAtual(): string {
  return sessionStorage.getItem(CHAVE_USUARIO) ?? localStorage.getItem(CHAVE_USUARIO) ?? "3";
}

export function definirUsuarioId(id: string): void {
  sessionStorage.setItem(CHAVE_USUARIO, id);
  localStorage.setItem(CHAVE_USUARIO, id);
}

/** Quem está chamando: token do Okta, ou o usuário de teste no modo dev. */
export function identificacao(): Record<string, string> {
  if (modoLogin() === "okta") {
    const t = tokenAtual();
    return t ? { Authorization: `Bearer ${t}` } : {};
  }
  return { "X-Usuario-Id": usuarioIdAtual() };
}

/** Sessão do Okta venceu: volta ao Okta (que, com a sessão dele ativa, devolve direto). */
function sessaoExpirada(status: number) {
  if (status === 401 && modoLogin() === "okta") void entrar();
}

export class ErroApi extends Error {
  readonly status: number;

  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}

type Valor = string | number | boolean | null | undefined;
/** Lista = parâmetro repetido (ex.: tag_id=1&tag_id=2). */
type Parametros = Record<string, Valor | (string | number)[]>;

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
        // validação própria do backend vem como "Value error, <frase>": mostra só a frase
        const msg = e.msg?.replace(/^Value error, /, "");
        return campo ? `${campo}: ${msg}` : msg;
      })
      .join("; ");
  }
  return `Erro ${status} ao falar com o servidor.`;
}

export async function api<T>(caminho: string, opcoes: Opcoes = {}): Promise<T> {
  const url = new URL(`/api${caminho}`, window.location.origin);
  for (const [chave, valor] of Object.entries(opcoes.params ?? {})) {
    if (Array.isArray(valor)) for (const v of valor) url.searchParams.append(chave, String(v));
    else if (valor !== undefined && valor !== null && valor !== "") url.searchParams.set(chave, String(valor));
  }

  const headers: Record<string, string> = identificacao();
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
  sessaoExpirada(resposta.status);
  if (!resposta.ok) throw new ErroApi(resposta.status, mensagemDeErro(resposta.status, corpo));
  return corpo as T;
}

/** Envia um arquivo (multipart). Usado nos anexos. */
export async function enviarArquivo<T>(caminho: string, arquivo: File, campos: Record<string, string> = {}): Promise<T> {
  const dados = new FormData();
  dados.append("arquivo", arquivo);
  for (const [k, v] of Object.entries(campos)) dados.append(k, v);
  let resposta: Response;
  try {
    resposta = await fetch(`/api${caminho}`, {
      method: "POST",
      headers: identificacao(),
      body: dados,
    });
  } catch {
    throw new ErroApi(0, "Não foi possível conectar à API.");
  }
  const corpo: unknown = await resposta.json().catch(() => null);
  sessaoExpirada(resposta.status);
  if (!resposta.ok) throw new ErroApi(resposta.status, mensagemDeErro(resposta.status, corpo));
  return corpo as T;
}

/** Conteúdo de um anexo como URL local (blob:), para mostrar na tela sem baixar. */
const urlsAnexos = new Map<number, Promise<string>>();

export function urlAnexo(id: number, tipo?: string): Promise<string> {
  let url = urlsAnexos.get(id);
  if (!url) {
    url = (async () => {
      const resposta = await fetch(`/api/anexos/${id}`, { headers: identificacao() });
      if (!resposta.ok) {
        const corpo: unknown = await resposta.json().catch(() => null);
        throw new ErroApi(resposta.status, mensagemDeErro(resposta.status, corpo));
      }
      const blob = await resposta.blob();
      // usa o tipo cadastrado: o navegador precisa dele para mostrar imagem/PDF
      return URL.createObjectURL(tipo && blob.type !== tipo ? new Blob([blob], { type: tipo }) : blob);
    })();
    url.catch(() => urlsAnexos.delete(id)); // erro: tenta de novo na próxima vez
    urlsAnexos.set(id, url);
  }
  return url;
}

/**
 * Baixa um anexo. Não dá para usar um link simples porque a API exige a
 * identificação do usuário: busca o arquivo e entrega ao navegador como download.
 */
export async function baixarAnexo(id: number, nome: string, tipo?: string): Promise<void> {
  const url = await urlAnexo(id, tipo);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  a.click();
}
