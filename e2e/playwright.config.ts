import { defineConfig, devices } from "@playwright/test";

// Instância própria dos testes: API na 8011 (banco temporário com seed) e Vite na 5181.
// Não usa as portas 8010/5180 nem o banco de desenvolvimento.
const URL_APP = "http://localhost:5181";
// E2E_REUSAR=1 reaproveita servidores já de pé nas portas de teste (só para depurar; o padrão é subir tudo limpo)
const reusar = !!process.env.E2E_REUSAR;

export default defineConfig({
  testDir: "./testes",
  workers: 1, // máquina com pouca memória; também evita corrida no banco compartilhado
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: URL_APP,
    trace: "retain-on-failure",
    video: "off",
    screenshot: "off",
    locale: "pt-BR",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node scripts/api.mjs",
      url: "http://127.0.0.1:8011/api/auth/config",
      reuseExistingServer: reusar,
      timeout: 120_000,
    },
    {
      command: "npm run dev -- --bypass-lock",
      cwd: "../frontend",
      url: URL_APP,
      reuseExistingServer: reusar,
      timeout: 120_000,
      env: { VITE_PORTA: "5181", VITE_API_ALVO: "http://127.0.0.1:8011" },
    },
  ],
});
