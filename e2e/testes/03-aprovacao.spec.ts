import type { Browser, Page } from "@playwright/test";

import { criarChamadoApi, entrarComo, expect, statusDoChamado, test, unico } from "./apoio";

/** O operador pede aprovação do administrador no chamado (pela tela). */
async function operadorPedeAprovacao(page: Page, id: number) {
  await entrarComo(page, "operador");
  await page.goto(`/chamados/${id}`);
  await page.getByRole("button", { name: "Pedir aprovação" }).click();
  const modal = page.getByRole("dialog", { name: "Pedir aprovação" });
  await modal.getByRole("button", { name: /^Admin Teste/ }).click();
  await modal.getByRole("textbox", { name: /Mensagem para quem aprova/ }).fill("Compra de teste, R$ 100");
  await modal.getByRole("button", { name: "Pedir aprovação" }).click();
  await expect(modal).toBeHidden();
  await expect(page.getByText("Aguardando Aprovação").first()).toBeVisible();
}

/** Abre uma segunda sessão (outro contexto) já logada como administrador, no chamado. */
async function comoAdmin(browser: Browser, id: number) {
  const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await contexto.newPage();
  await entrarComo(page, "admin");
  await page.goto(`/chamados/${id}`);
  return { page, contexto };
}

test.describe("Aprovação de chamado", () => {
  test("operador pede, o aprovador aprova", async ({ page, request, browser }) => {
    const { id, codigo } = await criarChamadoApi(request, unico("Aprovar"));
    await operadorPedeAprovacao(page, id);

    const { page: admin, contexto } = await comoAdmin(browser, id);
    try {
      // a aprovação pendente aparece na lista do aprovador
      await admin.goto("/aprovacoes");
      await expect(admin.getByRole("listitem").filter({ hasText: codigo })).toBeVisible();

      await admin.goto(`/chamados/${id}`);
      const cartao = admin.getByRole("region", { name: "Sua aprovação" });
      await expect(cartao).toBeVisible();
      await cartao.getByRole("button", { name: "Aprovar" }).click();
      await expect(cartao).toBeHidden();
      await expect(admin.getByText("Aprovado por Admin Teste.")).toBeVisible();

      // sai da fila de pendentes e vai para "Já decididas"
      await admin.goto("/aprovacoes");
      await admin.getByRole("radio", { name: "Já decididas" }).click();
      await expect(admin.getByRole("listitem").filter({ hasText: codigo })).toBeVisible();
    } finally {
      await contexto.close();
    }

    // o operador vê a aprovação concedida no chamado
    expect(await statusDoChamado(request, id)).toBe("Aguardando Atendimento");
  });

  test("reprovar exige o motivo, que aparece na conversa", async ({ page, request, browser }) => {
    const { id } = await criarChamadoApi(request, unico("Reprovar"));
    await operadorPedeAprovacao(page, id);
    const motivo = unico("Fora do orçamento");

    const { page: admin, contexto } = await comoAdmin(browser, id);
    try {
      const cartao = admin.getByRole("region", { name: "Sua aprovação" });
      await cartao.getByRole("button", { name: "Reprovar" }).click();

      // sem motivo o botão de confirmar fica desabilitado
      const confirmar = cartao.getByRole("button", { name: "Reprovar" });
      await expect(confirmar).toBeDisabled();
      await cartao.getByRole("textbox", { name: /Por que você está reprovando/ }).fill("   ");
      await expect(confirmar).toBeDisabled();

      await cartao.getByRole("textbox", { name: /Por que você está reprovando/ }).fill(motivo);
      await expect(confirmar).toBeEnabled();
      await confirmar.click();

      await expect(cartao).toBeHidden();
      await expect(admin.getByText(motivo).first()).toBeVisible();
      await expect(admin.getByText(/Reprovado por Admin Teste/)).toBeVisible();
    } finally {
      await contexto.close();
    }
    expect(await statusDoChamado(request, id)).not.toBe("Aguardando Aprovação");
  });
});
