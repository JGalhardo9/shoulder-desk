import { expect, test as base, type APIRequestContext, type Page } from "@playwright/test";

/** Usuários do seed (ids fixos; o seletor de dev usa o mesmo id no cabeçalho X-Usuario-Id). */
export const USUARIOS = {
  admin: { id: "1", nome: "Admin Teste" },
  operador: { id: "2", nome: "Operador Teste" },
  solicitante: { id: "3", nome: "Loja Teste 01" },
} as const;
export type Papel = keyof typeof USUARIOS;

/** Entra no modo de desenvolvimento como o usuário do seed, sem passar pela tela de login. */
export async function entrarComo(page: Page, papel: Papel) {
  const { id } = USUARIOS[papel];
  await page.addInitScript((uid) => {
    localStorage.setItem("shoulderdesk.demonstracao", "1");
    sessionStorage.setItem("shoulderdesk.usuarioId", uid);
    localStorage.setItem("shoulderdesk.usuarioId", uid);
  }, id);
}

/** Texto único por rodada, para os testes não esbarrarem nos dados uns dos outros. */
export const unico = (prefixo: string) => `${prefixo} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export { base as test, expect };

/** Cria um chamado pela API (preparação rápida), em nome do solicitante do seed. Devolve id e código. */
export async function criarChamadoApi(request: APIRequestContext, assunto: string) {
  const r = await request.post("/api/chamados", {
    headers: { "X-Usuario-Id": USUARIOS.operador.id },
    data: { assunto, descricao: `Descrição de ${assunto}`, solicitante_id: Number(USUARIOS.solicitante.id) },
  });
  expect(r.status(), await r.text()).toBe(201);
  const c = (await r.json()) as { id: number; codigo: string };
  return { id: c.id, codigo: c.codigo };
}

/** Nome do status atual do chamado, lido da API (confere o que a tela mostra). */
export async function statusDoChamado(request: APIRequestContext, id: number) {
  const r = await request.get(`/api/chamados/${id}`, { headers: { "X-Usuario-Id": USUARIOS.operador.id } });
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { status: { nome: string } }).status.nome;
}
