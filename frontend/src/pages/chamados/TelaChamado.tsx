import { IconArrowLeft, IconCopy } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { api, ErroApi } from "@/api/client";
import type { ChamadoDetalhe } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { ErroCarregar } from "@/components/Pagina";
import {
  AnexosChamado,
  Comentarios,
  LogDoChamado,
} from "@/pages/chamados/AbasInternas";
import { Conversa } from "@/pages/chamados/Conversa";
import { VisualizadorProvider } from "@/pages/chamados/Visualizador";
import { NovaInteracao } from "@/pages/chamados/NovaInteracao";
import { CartaoMinhaAprovacao } from "@/pages/chamados/Aprovacao";
import { BotaoAssumir, PainelLateral } from "@/pages/chamados/PainelLateral";
import { SeloSla } from "@/pages/chamados/sla";
import { SugestaoIa } from "@/pages/chamados/SugestaoIa";
import { Codigo, SeloPrioridade, SeloStatus } from "@/pages/chamados/visual";
import { useLerAvisosDoChamado } from "@/layout/Sino";
import { NaoEncontrado } from "@/pages/EmConstrucao";
import { Abas } from "@/ui/Abas";
import { useAvisos } from "@/ui/Avisos";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA } from "@/ui/movimento";

type AbaChamado = "interacoes" | "comentarios" | "anexos" | "log";

function Esqueleto() {
  return (
    <div
      className="flex flex-col gap-6"
      aria-busy="true"
      aria-label="Carregando"
    >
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
    if (consulta.error instanceof ErroApi && consulta.error.status === 404)
      return <NaoEncontrado />;
    return <ErroCarregar erro={consulta.error} />;
  }
  return <Conteudo chamado={consulta.data} />;
}

function Conteudo({ chamado }: { chamado: ChamadoDetalhe }) {
  const { ehOperador } = useUsuario();
  useLerAvisosDoChamado(chamado.id);
  const avisar = useAvisos();
  const [aba, setAba] = useState<AbaChamado>("interacoes");

  const abas = [
    {
      valor: "interacoes" as const,
      rotulo: "Conversa",
      total: chamado.interacoes.length,
    },
    {
      valor: "anexos" as const,
      rotulo: "Arquivos",
      total: chamado.anexos.length,
    },
    ...(ehOperador
      ? [
          {
            valor: "comentarios" as const,
            rotulo: "Comentários da equipe",
            total: chamado.comentarios.length,
          },
          { valor: "log" as const, rotulo: "Histórico de alterações" },
        ]
      : []),
  ];

  return (
    // imagens e PDFs abrem num painel flutuante: dá para responder olhando o arquivo
    <VisualizadorProvider anexos={chamado.anexos}>
      <div className="flex flex-col gap-6">
        {/* topo: o essencial do chamado numa olhada */}
        <motion.header
          initial={{ opacity: 0, y: 8 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: { duration: DURACAO.entrada, ease: EASE_SAIDA },
          }}
        >
          <Link
            to="/chamados"
            className="inline-flex items-center gap-1 text-sm text-suave transition-colors hover:text-texto"
          >
            <IconArrowLeft size={15} /> Chamados
          </Link>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-[26px]">
                {chamado.assunto}
              </h1>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                <SeloStatus
                  status={chamado.status}
                  className="px-2.5 py-1 text-xs"
                />
                <SeloPrioridade prioridade={chamado.prioridade} />
                {chamado.sla_resumo && (
                  <SeloSla
                    resumo={chamado.sla_resumo}
                    className="px-2.5 py-1 text-xs"
                  />
                )}
                <span className="text-borda-forte" aria-hidden>
                  |
                </span>
                <button
                  type="button"
                  title="Copiar o código"
                  onClick={() => {
                    navigator.clipboard?.writeText(chamado.codigo);
                    avisar({
                      tipo: "info",
                      mensagem: `Código ${chamado.codigo} copiado.`,
                    });
                  }}
                  className="group inline-flex items-center gap-1"
                >
                  <Codigo codigo={chamado.codigo} />
                  <IconCopy
                    size={12}
                    className="text-suave opacity-0 transition-opacity group-hover:opacity-100"
                  />
                </button>
              </div>
            </div>
            <BotaoAssumir chamado={chamado} />
          </div>
        </motion.header>

        <CartaoMinhaAprovacao chamado={chamado} />

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex min-w-0 flex-col gap-5">
            <SugestaoIa chamado={chamado} />
            <Abas
              rotulo="Seções do chamado"
              abas={abas}
              valor={aba}
              aoMudar={setAba}
            />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={aba}
                initial={{ opacity: 0, y: 8 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { duration: DURACAO.base, ease: EASE_SAIDA },
                }}
                exit={{
                  opacity: 0,
                  y: -4,
                  transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
                }}
                className="flex flex-col gap-6"
              >
                {aba === "interacoes" && (
                  <>
                    <NovaInteracao chamado={chamado} />
                    <Conversa chamado={chamado} />
                  </>
                )}
                {aba === "comentarios" && <Comentarios chamado={chamado} />}
                {aba === "anexos" && <AnexosChamado chamado={chamado} />}
                {aba === "log" && <LogDoChamado chamado={chamado} />}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* painel fixo ao rolar em telas grandes */}
          <motion.aside
            className="lg:sticky lg:top-20"
            initial={{ opacity: 0, x: 12 }}
            animate={{
              opacity: 1,
              x: 0,
              transition: {
                duration: DURACAO.entrada,
                ease: EASE_SAIDA,
                delay: 0.08,
              },
            }}
          >
            <PainelLateral chamado={chamado} />
          </motion.aside>
        </div>
      </div>
    </VisualizadorProvider>
  );
}
