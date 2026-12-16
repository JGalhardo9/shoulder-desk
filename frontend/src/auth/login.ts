/**
 * Login pelo Okta (OIDC, Authorization Code + PKCE).
 *
 * O navegador vai até o Okta, a pessoa entra (com a conta da empresa) e volta em
 * /login/callback com um código; a biblioteca troca o código pelo token, sem
 * segredo no navegador. Toda chamada à API leva o token em Authorization: Bearer.
 *
 * No modo "dev" (API sem Okta configurado) nada disso roda: vale o seletor de
 * usuários de teste.
 */
import { UserManager, WebStorageStateStore, type User } from "oidc-client-ts";

export interface ConfigLogin {
  modo: "dev" | "okta";
  issuer?: string | null;
  client_id?: string | null;
}

export const CAMINHO_CALLBACK = "/login/callback";

let config: ConfigLogin = { modo: "dev" };
let gerenciador: UserManager | null = null;
let token: string | null = null;

export const modoLogin = () => config.modo;

/* Demonstração (modo dev): "entrou" = escolheu um usuário de teste na tela de login. */
const CHAVE_DEMONSTRACAO = "shoulderdesk.demonstracao";
export const sessaoDemonstracao = () =>
  localStorage.getItem(CHAVE_DEMONSTRACAO) === "1";
export const entrarDemonstracao = () =>
  localStorage.setItem(CHAVE_DEMONSTRACAO, "1");
export const tokenAtual = () => token;

export async function carregarConfig(): Promise<ConfigLogin> {
  const resposta = await fetch("/api/auth/config");
  if (!resposta.ok) throw new Error("Não foi possível falar com a API.");
  config = (await resposta.json()) as ConfigLogin;
  if (config.modo === "okta") {
    if (!config.issuer || !config.client_id)
      throw new Error("Okta sem issuer/client_id configurados na API.");
    gerenciador = new UserManager({
      authority: config.issuer,
      client_id: config.client_id,
      redirect_uri: `${window.location.origin}${CAMINHO_CALLBACK}`,
      post_logout_redirect_uri: window.location.origin,
      response_type: "code",
      scope: "openid profile email",
      // sessionStorage: o token some ao fechar a aba (o Okta mantém a sessão e entra direto)
      userStore: new WebStorageStateStore({ store: window.sessionStorage }),
      automaticSilentRenew: false,
    });
    gerenciador.events.addUserLoaded((u) => {
      token = u.access_token;
    });
    gerenciador.events.addUserUnloaded(() => {
      token = null;
    });
  }
  return config;
}

/** Usuário com token válido, ou null (precisa entrar). Trata a volta do Okta. */
export async function sessaoAtual(): Promise<User | null> {
  if (!gerenciador) return null;
  if (window.location.pathname === CAMINHO_CALLBACK) {
    const u = await gerenciador.signinRedirectCallback();
    const destino = (u.state as string | undefined) ?? "/";
    window.history.replaceState(null, "", destino);
    token = u.access_token;
    return u;
  }
  const u = await gerenciador.getUser();
  if (!u || u.expired) return null;
  token = u.access_token;
  return u;
}

/** Vai para o Okta; ao voltar, abre a tela em que a pessoa estava. */
export function entrar(): Promise<void> {
  const destino =
    window.location.pathname === CAMINHO_CALLBACK
      ? "/"
      : window.location.pathname + window.location.search;
  return gerenciador
    ? gerenciador.signinRedirect({ state: destino })
    : Promise.resolve();
}

export async function sair(): Promise<void> {
  if (!gerenciador) {
    // demonstração: volta para a tela de login
    localStorage.removeItem(CHAVE_DEMONSTRACAO);
    window.location.assign("/");
    return;
  }
  const u = await gerenciador.getUser();
  await gerenciador.removeUser();
  await gerenciador.signoutRedirect({ id_token_hint: u?.id_token });
}
