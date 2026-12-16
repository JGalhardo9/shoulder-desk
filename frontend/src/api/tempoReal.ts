/**
 * Atualização em tempo real: uma conexão aberta com GET /api/eventos (Server-Sent Events).
 * Cada aviso traz só o que mudou ("chamado 12", "notificação"); a tela busca de novo pela
 * API normal. Usa fetch (e não EventSource) porque a API exige o cabeçalho de identificação.
 * Se a conexão cair, tenta de novo sozinha; a checagem periódica das telas continua como reserva.
 */
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { identificacao } from "@/api/client";

export type EstadoTempoReal = "conectando" | "ao-vivo" | "reconectando";

type Evento = { tipo: "chamado"; id: number } | { tipo: "notificacao" };

/** O que atualizar para cada tipo de aviso. */
function chavesDe(e: Evento): string[][] {
  if (e.tipo === "chamado")
    return [["chamados"], ["chamado"], ["aprovacoes"], ["agenda"]];
  return [["notificacoes"], ["aprovacoes"]];
}

/** Junta avisos que chegam em rajada (uma resposta gera vários) numa atualização só. */
function criarAtualizador(qc: QueryClient) {
  const pendentes = new Map<string, string[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (e: Evento) => {
    for (const chave of chavesDe(e)) pendentes.set(chave.join("/"), chave);
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const chave of pendentes.values())
        void qc.invalidateQueries({ queryKey: chave });
      pendentes.clear();
    }, 250);
  };
}

/** Lê o fluxo "data: {...}\n\n" e chama aoReceber para cada evento. */
async function ler(
  corpo: ReadableStream<Uint8Array>,
  aoReceber: (e: Evento) => void,
  aoAbrir: () => void,
) {
  const leitor = corpo.getReader();
  const texto = new TextDecoder();
  let resto = "";
  aoAbrir();
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) return;
    resto += texto.decode(value, { stream: true });
    const blocos = resto.split("\n\n");
    resto = blocos.pop() ?? "";
    for (const bloco of blocos) {
      const dados = bloco
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("");
      if (!dados) continue; // ": pulso" e outros comentários
      try {
        aoReceber(JSON.parse(dados) as Evento);
      } catch {
        /* aviso malformado: ignora */
      }
    }
  }
}

/** Liga a conexão enquanto `chave` (o usuário logado) existir; troca de usuário reconecta. */
export function useTempoReal(chave: string | number | undefined) {
  const qc = useQueryClient();
  const [estado, setEstado] = useState<EstadoTempoReal>("conectando");

  useEffect(() => {
    if (chave === undefined) return;
    const controle = new AbortController();
    const atualizar = criarAtualizador(qc);
    let espera = 1000;

    async function conectar() {
      while (!controle.signal.aborted) {
        try {
          const r = await fetch("/api/eventos", {
            headers: { ...identificacao(), Accept: "text/event-stream" },
            signal: controle.signal,
          });
          if (!r.ok || !r.body) throw new Error(String(r.status));
          await ler(r.body, atualizar, () => {
            // voltou depois de cair: pode ter perdido avisos, então atualiza tudo uma vez
            if (espera > 1000)
              for (const k of [
                "chamados",
                "chamado",
                "notificacoes",
                "aprovacoes",
              ])
                void qc.invalidateQueries({ queryKey: [k] });
            espera = 1000;
            setEstado("ao-vivo");
          });
        } catch {
          if (controle.signal.aborted) return;
        }
        setEstado("reconectando");
        await new Promise((ok) => setTimeout(ok, espera));
        espera = Math.min(espera * 2, 30_000);
      }
    }
    setEstado("conectando");
    void conectar();
    return () => controle.abort();
  }, [chave, qc]);

  return estado;
}
