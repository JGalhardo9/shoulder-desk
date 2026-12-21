import { criarChamadoApi, entrarComo, expect, test, statusDoChamado, unico } from "./apoio";

test.describe("Operador atende o chamado", () => {
  test.beforeEach(async ({ page }) => entrarComo(page, "operador"));

  test("assume, responde, muda o status e finaliza com causa; o histórico mostra tudo", async ({ page, request }) => {
    const { id } = await criarChamadoApi(request, unico("Atendimento"));
    const resposta = unico("Resposta do operador");
    const mensagem = page.getByRole("textbox", { name: "Mensagem" });

    await page.goto(`/chamados/${id}`);
    await page.getByRole("button", { name: "Assumir chamado" }).click();
    await expect(page.getByRole("button", { name: "Assumir chamado" })).toHaveCount(0);
    await expect(page.getByRole("definition").filter({ hasText: "Você" })).toBeVisible();

    // responde e muda o status para Andamento
    await mensagem.fill(resposta);
    await page.getByRole("button", { name: "Escolha o status" }).click();
    await page.getByRole("option", { name: "Andamento" }).click();
    await page.getByRole("button", { name: "Enviar" }).click();
    await expect(page.getByText(resposta)).toBeVisible();
    await expect(page.getByText("Andamento").first()).toBeVisible();

    await expect(mensagem).toHaveValue(""); // o editor limpa depois de enviar; só então escreve de novo

    // finaliza: Resolvido exige a causa
    await mensagem.fill("Tudo certo, resolvido.");
    await page.getByRole("button", { name: "Escolha o status" }).click();
    await page.getByRole("option", { name: "Resolvido" }).click();
    await page.getByRole("combobox", { name: "Causa" }).click();
    await page.getByRole("option", { name: "Melhoria" }).click();
    await page.getByRole("button", { name: "Finalizar" }).click();
    await expect(page.getByText("Tudo certo, resolvido.")).toBeVisible();

    // histórico de alterações
    await page.getByRole("tab", { name: "Histórico de alterações" }).click();
    const historico = page.getByRole("list").filter({ hasText: "assumiu o chamado" });
    await expect(historico).toContainText("abriu o chamado");
    await expect(historico).toContainText("assumiu o chamado");
    await expect(historico).toContainText("Aguardando Atendimento → Andamento");
    await expect(historico).toContainText("Andamento → Resolvido");
  });

  test("não finaliza sem informar a causa", async ({ page, request }) => {
    const { id } = await criarChamadoApi(request, unico("Sem causa"));
    await page.goto(`/chamados/${id}`);
    await page.getByRole("button", { name: "Assumir chamado" }).click();
    await page.getByRole("textbox", { name: "Mensagem" }).fill("Tentando finalizar sem causa");
    await page.getByRole("button", { name: "Escolha o status" }).click();
    await page.getByRole("option", { name: "Resolvido" }).click();

    await expect(page.getByText("Para finalizar, informe a causa:")).toBeVisible();
    await page.getByRole("button", { name: "Finalizar" }).click();

    // a validação do sistema aparece (não o balão nativo do navegador)
    await expect(page.getByText("Escolha a causa para finalizar o chamado.")).toBeVisible();

    // nada é enviado: a conversa continua vazia, o editor mantém o texto e o status não mudou
    await expect(page.getByRole("combobox", { name: "Causa" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Mensagem" })).toHaveValue("Tentando finalizar sem causa");
    await expect(page.getByRole("tab", { name: /^Conversa 0/ })).toBeVisible();
    expect(await statusDoChamado(request, id)).toBe("Aguardando Atendimento");
  });
});
