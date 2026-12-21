import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Em desenvolvimento, /api é repassado para a API Python (porta 8010):
// o navegador fala só com o Vite e não há problema de CORS.
// Variáveis opcionais (usadas pela suíte e2e, que sobe uma instância própria):
//   VITE_PORTA (padrão 5180) e VITE_API_ALVO (padrão http://127.0.0.1:8010).
const porta = Number(process.env.VITE_PORTA ?? 5180);
const apiAlvo = process.env.VITE_API_ALVO ?? "http://127.0.0.1:8010";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    // 5180 fixa (a 5173 costuma estar ocupada por outros projetos Vite)
    port: porta,
    strictPort: true,
    proxy: {
      // 127.0.0.1 e não "localhost": o Node pode resolver localhost para IPv6 (::1),
      // e o uvicorn escuta só em IPv4
      "/api": apiAlvo,
    },
  },
});
