/**
 * "Aprovações": o que pediram para mim aprovar (qualquer perfil: gerente, coordenador, diretor).
 * Pendentes dá para aprovar aqui mesmo; para reprovar, abre o chamado (o motivo é obrigatório).
 */
import {
  IconCheck,
  IconChecklist,
  IconChevronRight,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Link, useSearchParams } from "react-router";

import { api } from "@/api/client";
import type { MinhasAprovacoes } from "@/api/tipos";
import { Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { situacaoAprovacao } from "@/pages/chamados/Aprovacao";
import { Codigo, SeloStatus } from "@/pages/chamados/visual";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoLink } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { Segmentado } from "@/ui/Controles";
import { formatarDataHora } from "@/ui/formato";
import { MOLA_VIVA } from "@/ui/movimento";

type Situacao = "pendentes" | "decididas";

export function Aprovacoes() {
  const [params, setParams] = useSearchParams();
  const situacao: Situacao =
    params.get("ver") === "decididas" ? "decididas" : "pendentes";
  const qc = useQueryClient();
  const avisar = useAvisos();

  const consulta = useQuery({
    queryKey: ["aprovacoes", situacao],
    queryFn: () => api<MinhasAprovacoes>(`/aprovacoes?situacao=${situacao}`),
    refetchInterval: 30_000,
  });

  const aprovar = useMutation({
    mutationFn: (chamadoId: number) =>
      api(`/chamados/${chamadoId}/aprovacoes/decidir`, {
        metodo: "POST",
        corpo: { aprovado: true },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["aprovacoes"] });
      qc.invalidateQueries({ queryKey: ["chamados"] });
      avisar({ tipo: "sucesso", mensagem: "Aprovado. A equipe foi avisada." });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível aprovar",
        mensagem: e.message,
      }),
  });

  const itens = consulta.data?.itens ?? [];

  return (
    <Pagina titulo="Aprovações" descricao="Pedidos que esperam a sua decisão">
      <div className="mb-4">
        <Segmentado<Situacao>
          rotulo="Quais aprovações"
          valor={situacao}
          aoMudar={(v) =>
            setParams(v === "pendentes" ? {} : { ver: v }, { replace: true })
          }
          opcoes={[
            {
              valor: "pendentes",
              rotulo: `Esperando você${consulta.data && situacao === "pendentes" ? ` (${consulta.data.pendentes})` : ""}`,
            },
            { valor: "decididas", rotulo: "Já decididas" },
          ]}
        />
      </div>

      {consulta.error ? (
        <ErroCarregar erro={consulta.error} />
      ) : consulta.isPending ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl bg-superficie-2"
            />
          ))}
        </div>
      ) : itens.length === 0 ? (
        <Cartao className="flex flex-col items-center gap-3 px-6 py-14 text-center">
          <motion.span
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={MOLA_VIVA}
            className="grid size-14 place-items-center rounded-2xl bg-emerald-500/12 text-emerald-500"
          >
            <IconChecklist size={28} />
          </motion.span>
          <p className="font-medium">
            {situacao === "pendentes"
              ? "Nada esperando por você"
              : "Nenhuma decisão ainda"}
          </p>
          <p className="max-w-sm text-sm text-suave">
            {situacao === "pendentes"
              ? "Quando alguém pedir a sua aprovação num chamado, ele aparece aqui e no sino."
              : "As aprovações que você decidir ficam guardadas aqui."}
          </p>
        </Cartao>
      ) : (
        <ul className="flex flex-col gap-3">
          <AnimatePresence initial={false}>
            {itens.map(({ chamado, aprovacao, pedido_por }, i) => {
              const s = situacaoAprovacao(aprovacao);
              return (
                <motion.li
                  key={aprovacao.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: { delay: Math.min(i, 8) * 0.04 },
                  }}
                  exit={{ opacity: 0, x: 24, transition: { duration: 0.2 } }}
                >
                  <Cartao className="flex flex-wrap items-center gap-4 p-4 sm:flex-nowrap">
                    <span
                      className={cn(
                        "grid size-10 shrink-0 place-items-center rounded-xl",
                        s.tom,
                      )}
                    >
                      <s.Icone size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-suave">
                        <Codigo codigo={chamado.codigo} />
                        <SeloStatus status={chamado.status} />
                      </div>
                      <Link
                        to={`/chamados/${chamado.id}`}
                        className="mt-1 block truncate font-medium hover:underline"
                      >
                        {chamado.assunto}
                      </Link>
                      <p className="mt-0.5 truncate text-xs text-suave">
                        {chamado.solicitante.nome}
                        {chamado.unidade && ` · ${chamado.unidade.nome}`}
                        {pedido_por && ` · pedido por ${pedido_por}`}
                        {" · "}
                        {situacao === "pendentes"
                          ? formatarDataHora(aprovacao.criado_em)
                          : `${s.rotulo.toLowerCase()} em ${formatarDataHora(aprovacao.decidido_em)}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {situacao === "pendentes" && !aprovacao.na_vez && (
                        <span className="text-xs text-suave">
                          Ainda não é a sua vez
                        </span>
                      )}
                      {situacao === "pendentes" && aprovacao.na_vez && (
                        <Botao
                          tamanho="sm"
                          icone={<IconCheck size={14} />}
                          carregando={
                            aprovar.isPending &&
                            aprovar.variables === chamado.id
                          }
                          onClick={() => aprovar.mutate(chamado.id)}
                          className="bg-emerald-600 shadow-none hover:bg-emerald-700"
                        >
                          Aprovar
                        </Botao>
                      )}
                      <BotaoLink
                        tamanho="sm"
                        variante="secundario"
                        to={`/chamados/${chamado.id}`}
                      >
                        {situacao === "pendentes" && aprovacao.na_vez
                          ? "Ver e decidir"
                          : "Abrir"}
                        <IconChevronRight size={14} />
                      </BotaoLink>
                    </div>
                  </Cartao>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </Pagina>
  );
}
