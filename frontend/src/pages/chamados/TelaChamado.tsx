import { IconArrowLeft, IconCopy } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { api, ErroApi } from "@/api/client";
import type { ChamadoDetalhe } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Bloco, ErroCarregar, Pagina } from "@/components/Pagina";
import { AnexosChamado, Comentarios, LogDoChamado } from "@/pages/chamados/AbasInternas";
import { Historico } from "@/pages/chamados/Historico";
import { NovaInteracao } from "@/pages/chamados/NovaInteracao";
import { PainelLateral } from "@/pages/chamados/PainelLateral";
import { Codigo, SeloPrioridade, SeloStatus } from "@/pages/chamados/visual";
import { NaoEncontrado } from "@/pages/EmConstrucao";
import { Abas } from "@/ui/Abas";
import { useAvisos } from "@/ui/Avisos";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA } from "@/ui/movimento";

type AbaChamado = "interacoes" | "comentarios" | "anexos" | "log";

function Esqueleto() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Carregando">
      <div className="esqueleto h-5 w-40" />
      <div className="esqueleto h-9 w-2/3" />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-4">
          <div className="esqueleto h-11" />
          <div className="esqueleto h-48 rounded-2xl" />
          <div className="esqueleto h-24 rounded-2xl" />
        </div>
        <div className="flex flex-col gap-4">
          <div className="esqueleto h-44 rounded-2xl" />
          <div className="esqueleto h-32 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export function TelaChamado() {
  const { id = "" } = useParams();
  const numero = Number(id);
  const consulta = useQuery({
    queryKey: ["chamado", numero],
    queryFn: () => api<ChamadoDetalhe>(`/chamados/${numero}`),
    enabled: Number.isInteger(numero) && numero > 0,
    refetchInterval: 30_000, // vê respostas de outras pessoas sem recarregar
  });

  if (!Number.isInteger(numero) || numero <= 0) return <NaoEncontrado />;
  if (consulta.isPending) return <Esqueleto />;
  if (consulta.error) {
    if (consulta.error instanceof ErroApi && consulta.error.status === 404) return <NaoEncontrado />;
    return <ErroCarregar erro={consulta.error} />;
  }
  return <Conteudo chamado={consulta.data} />;
}

function Conteudo({ chamado }: { chamado: ChamadoDetalhe }) {
  const { ehOperador } = useUsuario();
  const avisar = useAvisos();
  const [aba, setAba] = useState<AbaChamado>("interacoes");

  const abas = [
    { valor: "interacoes" as const, rotulo: "Interações", total: chamado.interacoes.length },
    ...(ehOperador ? [{ valor: "comentarios" as const, rotulo: "Comentários", total: chamado.comentarios.length }] : []),
    { valor: "anexos" as const, rotulo: "Anexos", total: chamado.anexos.length },
    ...(ehOperador ? [{ valor: "log" as const, rotulo: "Log" }] : []),
  ];

  return (
    <Pagina
      titulo={chamado.assunto}
      descricao={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Link to="/chamados" className="inline-flex items-center gap-1 text-suave transition-colors hover:text-texto">
            <IconArrowLeft size={14} /> Chamados
          </Link>
          <button
            type="button"
            title="Copiar o código"
            onClick={() => {
              navigator.clipboard?.writeText(chamado.codigo);
              avisar({ tipo: "info", mensagem: `Código ${chamado.codigo} copiado.` });
            }}
            className="group inline-flex items-center gap-1"
          >
            <Codigo codigo={chamado.codigo} />
            <IconCopy size={12} className="text-suave opacity-0 transition-opacity group-hover:opacity-100" />
          </button>
          <SeloStatus status={chamado.status} />
          <SeloPrioridade prioridade={chamado.prioridade} />
        </span>
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Bloco className="flex min-w-0 flex-col gap-5">
          <Abas rotulo="Seções do chamado" abas={abas} valor={aba} aoMudar={setAba} />
          {/* troca de aba: a seção antiga sai rápido, a nova entra assentando */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={aba}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: DURACAO.base, ease: EASE_SAIDA } }}
              exit={{ opacity: 0, y: -4, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
              className="flex flex-col gap-6"
            >
              {aba === "interacoes" && (
                <>
                  <NovaInteracao chamado={chamado} />
                  <Historico chamado={chamado} />
                </>
              )}
              {aba === "comentarios" && <Comentarios chamado={chamado} />}
              {aba === "anexos" && <AnexosChamado chamado={chamado} />}
              {aba === "log" && <LogDoChamado chamado={chamado} />}
            </motion.div>
          </AnimatePresence>
        </Bloco>

        {/* painel fixo ao rolar em telas grandes */}
        <Bloco className="lg:sticky lg:top-20">
          <PainelLateral chamado={chamado} />
        </Bloco>
      </div>
    </Pagina>
  );
}
