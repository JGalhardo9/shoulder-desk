import { entrarComo, expect, test, unico } from "./apoio";

test.describe("Solicitante abre chamado pelo catálogo", () => {
  test.beforeEach(async ({ page }) => entrarComo(page, "solicitante"));

  test("abre o chamado e o vê em Meus chamados", async ({ page }) => {
    const descricao = unico("Preciso de ajuda com a retaguarda");

    await page.goto("/");
    await page.getByRole("button", { name: "Criar chamado" }).click();
    const modal = page.getByRole("dialog", { name: "Criar Chamado" });
    await modal.getByRole("button", { name: /^TI / }).click();
    await modal.getByRole("button", { name: /^Sistemas / }).click();
    await modal.getByRole("button", { name: "NOVA VERSÃO TESTES" }).click();
    await modal.getByRole("textbox", { name: /Descrição/ }).fill(descricao);
    await modal.getByRole("button", { name: "Criar chamado" }).click();

    // cai na tela do chamado, com a descrição como primeira mensagem
    await expect(page).toHaveURL(/\/chamados\/\d+$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("NOVA VERSÃO TESTES");
    await expect(page.getByText(descricao)).toBeVisible();
    const codigo = (await page.getByRole("button", { name: /^#\d{4}-\d+$/ }).innerText()).trim();

    // aparece na lista "Meus chamados"
    await page.getByRole("link", { name: "Meus chamados" }).click();
    await expect(page.getByRole("heading", { name: "Meus chamados", level: 1 })).toBeVisible();
    await expect(page.getByText(codigo).first()).toBeVisible();
  });

  test("não deixa criar sem descrição", async ({ page }) => {
    await page.goto("/chamados/novo");
    const modal = page.getByRole("dialog", { name: "Criar Chamado" });
    await modal.getByRole("button", { name: /^TI / }).click();
    await modal.getByRole("button", { name: /^Sistemas / }).click();
    await modal.getByRole("button", { name: "NOVA VERSÃO TESTES" }).click();

    await expect(modal.getByText("Falta: a descrição")).toBeVisible();
    await expect(modal.getByRole("button", { name: "Criar chamado" })).toBeDisabled();
    // descrição só com espaços continua inválida
    await modal.getByRole("textbox", { name: /Descrição/ }).fill("   ");
    await expect(modal.getByRole("button", { name: "Criar chamado" })).toBeDisabled();
  });
});
