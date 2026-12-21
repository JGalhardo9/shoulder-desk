// Sobe a API de teste: porta 8011, banco SQLite temporário que nasce com o seed a cada rodada.
// Nunca toca em backend/shoulderdesk_dev.db (a API de desenvolvimento usa a porta 8010).
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const tmp = join(aqui, "..", ".tmp");
const banco = join(tmp, "e2e.db");
rmSync(tmp, { recursive: true, force: true });
mkdirSync(join(tmp, "uploads"), { recursive: true });

const filho = spawn(
  "uv",
  ["run", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8011"],
  {
    cwd: join(aqui, "..", "..", "backend"),
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      AUTH_MODO: "dev",
      DATABASE_URL: `sqlite:///${banco.replaceAll("\\", "/")}`,
      ANEXOS_DIR: join(tmp, "uploads"),
      IA_HABILITADA: "false",
      // chave Fernet fixa, só para os testes (sem ela o cadastro de webhook falha com 503)
      WEBHOOK_CHAVE_SEGREDO: "dGVzdGUtZTJlLXNoYWRvd2Rlc2stY2hhdmUtZml4YTE9",
    },
  },
);
const parar = () => filho.kill();
process.on("SIGTERM", parar);
process.on("SIGINT", parar);
filho.on("exit", (c) => process.exit(c ?? 0));
