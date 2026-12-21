import { entrarComo, expect, test, USUARIOS } from "./apoio";

const TELAS_ADMIN = [
  { rota: "/acessos", titulo: "Acessos", item: "Acessos" },
  { rota: "/admin/auditoria", titulo: "Auditoria", item: "Auditoria" },
  { rota: "/admin/tarefas-agendadas", titulo: "Tarefas agendadas", item: "Tarefas agendadas" },
  { rota: "/tokens", titulo: "Tokens de API", item: "Tokens de API" },
  { rota: "/admin/webhooks", titulo: "Webhooks", item: "Webhooks" },
];

test.describe("Permissões por perfil", () => {
  test("solicitante não vê Administração nem as telas de admin", async ({ page }) => {
    await entrarComo(page, "solicitante");
    await page.goto("/");
    const menu = page.getByRole("navigation", { name: "Principal" });
    await expect(menu.getByRole("link", { name: "Meus chamados" })).toBeVisible();
    await expect(menu.getByRole("button", { name: "Administração" })).toHaveCount(0);
    await expect(menu.getByRole("button", { name: "Cadastros" })).toHaveCount(0);

    // digitando o endereço na mão também é barrado
    for (const { rota } of TELAS_ADMIN) {
      await page.goto(rota);
      await expect(page.getByRole("heading", { level: 1, name: "Sem permissão" })).toBeVisible();
    }
  });

  test("a API recusa o solicitante nas rotas de admin", async ({ request }) => {
    for (const rota of ["/api/tokens", "/api/webhooks", "/api/auditoria"]) {
      const r = await request.get(rota, { headers: { "X-Usuario-Id": USUARIOS.solicitante.id } });
      expect(r.status(), rota).toBe(403);
    }
  });

  test("operador não vê Administração", async ({ page }) => {
    await entrarComo(page, "operador");
    await page.goto("/");
    const menu = page.getByRole("navigation", { name: "Principal" });
    await expect(menu.getByRole("button", { name: "Cadastros" })).toBeVisible();
    await expect(menu.getByRole("button", { name: "Administração" })).toHaveCount(0);
    await page.goto("/tokens");
    await expect(page.getByRole("heading", { level: 1, name: "Sem permissão" })).toBeVisible();
  });

  test("admin vê Administração com todas as telas e consegue abri-las", async ({ page }) => {
    await entrarComo(page, "admin");
    await page.goto("/");
    const menu = page.getByRole("navigation", { name: "Principal" });
    await menu.getByRole("button", { name: "Administração" }).click();
    for (const { item } of TELAS_ADMIN) {
      await expect(menu.getByRole("link", { name: item })).toBeVisible();
    }
    for (const { item, titulo } of TELAS_ADMIN) {
      await menu.getByRole("link", { name: item }).click();
      await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
    }
  });
});
