import { criarChamadoApi, entrarComo, expect, test, unico } from "./apoio";

async function criarTag(page: import("@playwright/test").Page, nome: string) {
  await page.goto("/cadastros/tags");
  await page.getByRole("button", { name: /^Novo\(a\) tag/ }).click();
  const modal = page.getByRole("dialog", { name: /Novo\(a\) tag/ });
  await modal.getByRole("textbox", { name: /^Nome/ }).fill(nome);
  await modal.getByRole("button", { name: "Salvar" }).click();
  await expect(modal).toBeHidden();
}

test.describe("Tags", () => {
  test("admin cria a tag; operador aplica no chamado e filtra a lista por ela", async ({ page, browser, request }) => {
    const nomeTag = unico("tag-e2e");
    const comTag = await criarChamadoApi(request, unico("Com tag"));
    const semTag = await criarChamadoApi(request, unico("Sem tag"));

    // admin cadastra
    await entrarComo(page, "admin");
    await criarTag(page, nomeTag);
    await expect(page.getByRole("row", { name: new RegExp(nomeTag) }).or(page.getByText(nomeTag)).first()).toBeVisible();

    // operador aplica (sessão própria)
    const contexto = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const op = await contexto.newPage();
    try {
      await entrarComo(op, "operador");
      await op.goto(`/chamados/${comTag.id}`);
      await op.getByRole("combobox", { name: "Aplicar uma tag" }).click();
      await op.getByRole("option", { name: nomeTag }).click();
      const aplicadas = op.getByRole("list", { name: "Tags aplicadas" });
      await expect(aplicadas).toContainText(nomeTag);

      // filtra a lista por ela: só o chamado com tag aparece
      await op.goto("/chamados");
      await op.getByRole("tab", { name: /^Todos/ }).click();
      await expect(op.getByText(semTag.codigo).first()).toBeVisible();
      await op.getByRole("combobox", { name: "Filtrar por tag" }).click();
      await op.getByRole("option", { name: nomeTag }).click();
      await expect(op.getByText(comTag.codigo).first()).toBeVisible();
      await expect(op.getByText(semTag.codigo)).toHaveCount(0);

      // tirar o filtro traz os dois de volta
      await op.getByRole("button", { name: `Tirar a tag ${nomeTag} do filtro` }).click();
      await expect(op.getByText(semTag.codigo).first()).toBeVisible();

      // tirar a tag do chamado
      await op.goto(`/chamados/${comTag.id}`);
      await op.getByRole("button", { name: `Tirar a tag ${nomeTag}` }).click();
      await expect(op.getByText("Sem tags.")).toBeVisible();
    } finally {
      await contexto.close();
    }
  });

  test("não aceita tag com nome em branco", async ({ page, request }) => {
    await entrarComo(page, "admin");
    await page.goto("/cadastros/tags");
    await page.getByRole("button", { name: /^Novo\(a\) tag/ }).click();
    const modal = page.getByRole("dialog", { name: /Novo\(a\) tag/ });
    await modal.getByRole("textbox", { name: /^Nome/ }).fill("   ");
    await modal.getByRole("button", { name: "Salvar" }).click();
    // não cria: o formulário continua aberto e nenhuma tag em branco entra na lista
    await expect(modal).toBeVisible();
    await modal.getByRole("button", { name: "Cancelar" }).click();
    const r = await request.get("/api/tags", { headers: { "X-Usuario-Id": "2" } });
    const tags = (await r.json()) as { nome: string }[];
    expect(tags.filter((t) => !t.nome.trim())).toHaveLength(0);
  });

  test("operador não cadastra tag (a API recusa)", async ({ request }) => {
    const r = await request.post("/api/tags", {
      headers: { "X-Usuario-Id": "2" },
      data: { nome: unico("proibida") },
    });
    expect(r.status()).toBe(403);
  });
});
