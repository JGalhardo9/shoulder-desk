/**
 * Aprovações do chamado.
 * - Operador: "Pedir aprovação" (escolhe quem aprova, todos juntos ou um de cada vez) e "Cancelar pedido".
 * - Aprovador (qualquer perfil): cartão "Sua aprovação" no topo do chamado, com Aprovar / Reprovar.
 * Enquanto houver aprovação pendente o chamado fica em "Aguardando Aprovação" (SLA pausado).
 */
import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconChecklist,
  IconClock,
  IconSearch,
  IconX,
} from "@tabler/icons-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from "react";

import { api } from "@/api/client";
import { useUsuarios } from "@/api/opcoes";
import type { Aprovacao, ChamadoDetalhe, MinhasAprovacoes } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Avatar } from "@/layout/MenuUsuario";
import { useAtualizarChamado } from "@/pages/chamados/comum";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { Interruptor } from "@/ui/Controles";
import { formatarDataHora } from "@/ui/formato";
import { Modal } from "@/ui/Modal";
import { MOLA_VIVA } from "@/ui/movimento";
import { AreaTexto } from "@/ui/Selecao";

/** Quantas aprovações esperam por mim (menu e Início). */
export function useAprovacoesPendentes() {
  return useQuery({
    queryKey: ["aprovacoes", "pendentes"],
    queryFn: () => api<MinhasAprovacoes>("/aprovacoes?situacao=pendentes"),
    refetchInterval: 30_000,
  });
}

/** Situação de uma aprovação em palavras (nunca só a cor). */
export function situacaoAprovacao(a: Aprovacao) {
  if (a.decisao === "A")
    return {
      rotulo: "Aprovou",
      tom: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/12",
      Icone: IconCheck,
    };
  if (a.decisao === "R")
    return {
      rotulo: "Reprovou",
      tom: "text-rose-500 bg-rose-500/12",
      Icone: IconX,
    };
  if (a.na_vez)
    return {
      rotulo: "Aguardando",
      tom: "text-amber-700 dark:text-amber-300 bg-amber-500/12",
      Icone: IconClock,
    };
  return {
    rotulo: "Na fila",
    tom: "text-suave bg-superficie-2",
    Icone: IconClock,
  };
}

/* ---------------- painel lateral ---------------- */

export function SecaoAprovacao({
  chamado,
  podeCancelar,
}: {
  chamado: ChamadoDetalhe;
  podeCancelar: boolean;
}) {
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const pendentes = chamado.aprovacoes.filter((a) => a.decisao === null);
  const lista = chamado.aprovacoes;
  const sequencial = new Set(chamado.aprovacoes.map((a) => a.ordem)).size > 1;

  const cancelar = useMutation({
    mutationFn: () =>
      api(`/chamados/${chamado.id}/aprovacoes/cancelar`, {
        metodo: "POST",
        corpo: {},
      }),
    onSuccess: async () => {
      await atualizar();
      avisar({ tipo: "sucesso", mensagem: "Pedido de aprovação cancelado." });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível cancelar",
        mensagem: e.message,
      }),
  });

  if (!lista.length)
    return <p className="text-sm text-suave">Nenhuma aprovação pedida.</p>;

  return (
    <div className="flex flex-col gap-2">
      {sequencial && pendentes.length > 0 && (
        <p className="text-xs text-suave">Um de cada vez, nesta ordem.</p>
      )}
      <ul className="flex flex-col gap-2">
        {lista.map((a) => {
          const s = situacaoAprovacao(a);
          return (
            <li key={a.id} className="flex items-start gap-2.5">
              <Avatar nome={a.aprovador.nome} className="size-7 text-[10px]" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm">{a.aprovador.nome}</span>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                      s.tom,
                    )}
                  >
                    <s.Icone size={11} stroke={2.4} />
                    {s.rotulo}
                  </span>
                </div>
                {a.justificativa && (
                  <p className="mt-0.5 text-xs break-words text-suave">
                    “{a.justificativa}”
                  </p>
                )}
                {a.decidido_em && (
                  <p className="text-[11px] text-suave/80">
                    {formatarDataHora(a.decidido_em)}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {podeCancelar && pendentes.length > 0 && (
        <Botao
          tamanho="sm"
          variante="fantasma"
          className="-ml-3 self-start"
          carregando={cancelar.isPending}
          onClick={() => cancelar.mutate()}
        >
          Cancelar pedido
        </Botao>
      )}
    </div>
  );
}

/* ---------------- pedir aprovação ---------------- */

export function ModalPedirAprovacao({
  chamado,
  aberto,
  aoFechar,
}: {
  chamado: ChamadoDetalhe;
  aberto: boolean;
  aoFechar: () => void;
}) {
  const { usuario } = useUsuario();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const usuarios = useUsuarios(aberto);
  const [escolhidos, setEscolhidos] = useState<number[]>([]);
  const [sequencial, setSequencial] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [busca, setBusca] = useState("");
  const [abertoAntes, setAbertoAntes] = useState(aberto);
  if (aberto !== abertoAntes) {
    setAbertoAntes(aberto);
    if (aberto) {
      setEscolhidos([]);
      setSequencial(false);
      setMensagem("");
      setBusca("");
    }
  }

  const porId = new Map((usuarios.data ?? []).map((u) => [u.id, u]));
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const candidatos = (usuarios.data ?? [])
    .filter(
      (u) => u.ativo && u.id !== usuario?.id && !escolhidos.includes(u.id),
    )
    .filter(
      (u) =>
        !termo ||
        `${u.nome} ${u.email}`.toLocaleLowerCase("pt-BR").includes(termo),
    )
    .sort(
      (a, b) =>
        ({ A: 0, O: 1, S: 2 })[a.perfil] - { A: 0, O: 1, S: 2 }[b.perfil] ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    );

  const mover = (i: number, d: -1 | 1) =>
    setEscolhidos((l) => {
      const n = [...l];
      [n[i], n[i + d]] = [n[i + d], n[i]];
      return n;
    });

  const pedir = useMutation({
    mutationFn: () =>
      api(`/chamados/${chamado.id}/aprovacoes`, {
        metodo: "POST",
        corpo: {
          aprovadores_ids: escolhidos,
          sequencial,
          mensagem: mensagem.trim() || null,
        },
      }),
    onSuccess: async () => {
      await atualizar();
      aoFechar();
      avisar({
        tipo: "sucesso",
        mensagem: "Aprovação pedida. O SLA fica pausado até a decisão.",
      });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível pedir",
        mensagem: e.message,
      }),
  });

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Pedir aprovação">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (escolhidos.length) pedir.mutate();
        }}
      >
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-suave">
            Quem tem que aprovar (escolha uma ou mais pessoas)
          </span>
          {escolhidos.length > 0 && (
            <ol className="flex flex-col gap-1.5">
              <AnimatePresence initial={false}>
                {escolhidos.map((id, i) => {
                  const u = porId.get(id);
                  return (
                    <motion.li
                      key={id}
                      layout
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      transition={MOLA_VIVA}
                      className="flex items-center gap-2.5 rounded-xl border border-borda bg-superficie-2/60 py-1.5 pr-1.5 pl-2.5"
                    >
                      {sequencial && (
                        <span className="w-4 text-center text-xs font-semibold text-marca-500 tabular-nums">
                          {i + 1}
                        </span>
                      )}
                      <Avatar
                        nome={u?.nome ?? "?"}
                        className="size-7 text-[10px]"
                      />
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {u?.nome}
                      </span>
                      {sequencial && (
                        <>
                          <BotaoMini
                            rotulo="Subir"
                            disabled={i === 0}
                            onClick={() => mover(i, -1)}
                          >
                            <IconArrowUp size={14} />
                          </BotaoMini>
                          <BotaoMini
                            rotulo="Descer"
                            disabled={i === escolhidos.length - 1}
                            onClick={() => mover(i, 1)}
                          >
                            <IconArrowDown size={14} />
                          </BotaoMini>
                        </>
                      )}
                      <BotaoMini
                        rotulo={`Tirar ${u?.nome ?? ""}`}
                        onClick={() =>
                          setEscolhidos((l) => l.filter((x) => x !== id))
                        }
                      >
                        <IconX size={14} />
                      </BotaoMini>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ol>
          )}
          <Campo
            icone={<IconSearch size={16} />}
            placeholder="Buscar pessoa pelo nome ou e-mail"
            value={busca}
            onChange={(e) => setBusca(e.currentTarget.value)}
            data-autofocus
          />
          {candidatos.length > 0 && (
            <div
              data-lenis-prevent
              className="flex max-h-52 flex-col overflow-y-auto rounded-xl border border-borda p-1"
            >
              {candidatos.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setEscolhidos((l) => [...l, u.id]);
                    setBusca("");
                  }}
                  className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-superficie-2"
                >
                  <Avatar nome={u.nome} className="size-7 text-[10px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{u.nome}</span>
                    <span className="block truncate text-[11px] text-suave">
                      {u.email}
                    </span>
                  </span>
                  <span className="text-xs text-marca-500">Adicionar</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <label className="flex items-center justify-between gap-4 rounded-xl border border-borda px-3.5 py-3 text-sm">
          <span>
            Um de cada vez, nesta ordem
            <span className="block text-xs text-suave">
              {sequencial
                ? "O próximo só é chamado depois que o anterior aprovar."
                : "Todos recebem o pedido ao mesmo tempo."}
            </span>
          </span>
          <Interruptor
            rotulo="Um de cada vez"
            ligado={sequencial}
            aoMudar={setSequencial}
          />
        </label>

        <AreaTexto
          rotulo="Mensagem para quem aprova (opcional)"
          placeholder="Ex.: compra de notebook, valor R$ 4.200"
          maxLength={500}
          value={mensagem}
          onChange={(e) => setMensagem(e.currentTarget.value)}
          className="min-h-20"
        />

        <p className="text-xs text-suave">
          O chamado vai para{" "}
          <strong className="font-medium text-texto">
            Aguardando Aprovação
          </strong>{" "}
          e o SLA fica pausado até a decisão. Uma reprovação encerra o pedido.
        </p>

        <div className="flex items-center justify-end gap-2">
          <Botao type="button" variante="fantasma" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao
            type="submit"
            icone={<IconChecklist size={16} />}
            carregando={pedir.isPending}
            disabled={!escolhidos.length}
          >
            Pedir aprovação
          </Botao>
        </div>
      </form>
    </Modal>
  );
}

function BotaoMini({
  rotulo,
  children,
  ...resto
}: { rotulo: string; children: ReactNode } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      className="grid size-7 place-items-center rounded-lg text-suave transition-colors hover:bg-superficie hover:text-texto disabled:opacity-30"
      {...resto}
    >
      {children}
    </button>
  );
}

/* ---------------- a decisão do aprovador ---------------- */

/** Quem pediu (o autor da mensagem "Aprovação pedida…" mais recente). */
function quemPediu(chamado: ChamadoDetalhe): string | null {
  const pedido = [...chamado.interacoes]
    .reverse()
    .find((i) => i.texto?.startsWith("Aprovação pedida"));
  return (
    pedido?.autor.nome ??
    (chamado.aprovacoes.length ? chamado.aberto_por.nome : null)
  );
}

export function CartaoMinhaAprovacao({ chamado }: { chamado: ChamadoDetalhe }) {
  const { usuario } = useUsuario();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const [reprovando, setReprovando] = useState(false);
  const [motivo, setMotivo] = useState("");

  const minha = chamado.aprovacoes.find(
    (a) => a.decisao === null && a.aprovador.id === usuario?.id,
  );

  const decidir = useMutation({
    mutationFn: (aprovado: boolean) =>
      api(`/chamados/${chamado.id}/aprovacoes/decidir`, {
        metodo: "POST",
        corpo: { aprovado, justificativa: aprovado ? null : motivo.trim() },
      }),
    onSuccess: async (_, aprovado) => {
      await atualizar();
      setReprovando(false);
      avisar({
        tipo: "sucesso",
        mensagem: aprovado
          ? "Você aprovou o pedido."
          : "Você reprovou o pedido.",
      });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível registrar",
        mensagem: e.message,
      }),
  });

  if (!minha) return null;
  const pediu = quemPediu(chamado);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={MOLA_VIVA}
      aria-label="Sua aprovação"
      className="relative overflow-hidden rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-superficie to-superficie p-5"
    >
      <div className="flex flex-wrap items-start gap-4">
        <motion.span
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300"
          animate={minha.na_vez ? { rotate: [0, -8, 8, -4, 0] } : undefined}
          transition={{ duration: 0.8, delay: 0.4 }}
        >
          <IconChecklist size={22} />
        </motion.span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">
            {minha.na_vez
              ? "Sua aprovação é necessária"
              : "Você vai aprovar este pedido"}
          </h2>
          <p className="mt-0.5 text-sm text-suave">
            {minha.na_vez
              ? `${pediu ?? "A equipe"} pediu a sua aprovação. Leia o pedido abaixo e decida.`
              : "É um pedido em sequência: você será avisado quando chegar a sua vez."}
          </p>
        </div>
        {minha.na_vez && !reprovando && (
          <div className="flex gap-2">
            <Botao
              variante="secundario"
              icone={<IconX size={16} />}
              onClick={() => setReprovando(true)}
            >
              Reprovar
            </Botao>
            <Botao
              icone={<IconCheck size={16} />}
              carregando={decidir.isPending && decidir.variables === true}
              onClick={() => decidir.mutate(true)}
              className="bg-emerald-600 shadow-none hover:bg-emerald-700"
            >
              Aprovar
            </Botao>
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        {reprovando && (
          <motion.form
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
            onSubmit={(e) => {
              e.preventDefault();
              if (motivo.trim()) decidir.mutate(false);
            }}
          >
            <div className="flex flex-col gap-3 pt-4">
              <AreaTexto
                rotulo="Por que você está reprovando?"
                placeholder="O motivo aparece na conversa do chamado"
                maxLength={1000}
                required
                autoFocus
                value={motivo}
                onChange={(e) => setMotivo(e.currentTarget.value)}
                className="min-h-20"
              />
              <div className="flex justify-end gap-2">
                <Botao
                  type="button"
                  variante="fantasma"
                  onClick={() => setReprovando(false)}
                >
                  Voltar
                </Botao>
                <Botao
                  type="submit"
                  variante="perigo"
                  icone={<IconX size={16} />}
                  carregando={decidir.isPending}
                  disabled={!motivo.trim()}
                >
                  Reprovar
                </Botao>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

/* ---------------- bloco "quem deve aprovar" (na resposta) ---------------- */

const PESO_PERFIL = { A: 0, O: 1, S: 2 } as const;
const PAPEL_PERFIL = {
  A: "Coordenação",
  O: "Atendimento",
  S: "Solicitante",
} as const;

/** Aparece na resposta quando o status escolhido é "Aguardando Aprovação": escolher quem aprova é obrigatório. */
export function BlocoAprovadores({
  escolhidos,
  aoMudar,
  sequencial,
  aoMudarSequencial,
  faltando,
}: {
  escolhidos: number[];
  aoMudar: (ids: number[]) => void;
  sequencial: boolean;
  aoMudarSequencial: (v: boolean) => void;
  faltando: boolean;
}) {
  const { usuario } = useUsuario();
  const usuarios = useUsuarios();
  const [busca, setBusca] = useState("");
  const porId = new Map((usuarios.data ?? []).map((u) => [u.id, u]));
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const candidatos = (usuarios.data ?? [])
    .filter(
      (u) => u.ativo && u.id !== usuario?.id && !escolhidos.includes(u.id),
    )
    .filter(
      (u) =>
        !termo ||
        `${u.nome} ${u.email}`.toLocaleLowerCase("pt-BR").includes(termo),
    )
    .sort(
      (a, b) =>
        PESO_PERFIL[a.perfil] - PESO_PERFIL[b.perfil] ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    );
  const mover = (i: number, d: -1 | 1) => {
    const n = [...escolhidos];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    aoMudar(n);
  };

  return (
    <div
      className={cn(
        "rounded-xl border p-3 transition-colors",
        faltando
          ? "border-rose-500/50 bg-rose-500/[0.04]"
          : "border-amber-500/30 bg-amber-500/[0.05]",
      )}
    >
      <p className="mb-2.5 flex flex-wrap items-center gap-x-1.5 text-xs">
        <IconChecklist
          size={14}
          className="text-amber-600 dark:text-amber-300"
        />
        <span className="font-medium text-amber-700 dark:text-amber-300">
          Quem deve aprovar
        </span>
        <span className="text-rose-500">*</span>
        <span className="text-suave">
          · obrigatório para enviar · o SLA fica pausado até a decisão
        </span>
      </p>

      {escolhidos.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {escolhidos.map((id, i) => {
            const u = porId.get(id);
            return (
              <motion.span
                key={id}
                layout
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={MOLA_VIVA}
                className="inline-flex items-center gap-1.5 rounded-full border border-borda bg-superficie py-0.5 pr-1 pl-1"
              >
                {sequencial && (
                  <span className="pl-1 text-[11px] font-semibold text-marca-500">
                    {i + 1}º
                  </span>
                )}
                <Avatar nome={u?.nome ?? "?"} className="size-5 text-[8px]" />
                <span className="text-xs">{u?.nome}</span>
                {sequencial && escolhidos.length > 1 && (
                  <>
                    <BotaoMini
                      rotulo="Antes"
                      disabled={i === 0}
                      onClick={() => mover(i, -1)}
                    >
                      <IconArrowUp size={12} className="-rotate-90" />
                    </BotaoMini>
                    <BotaoMini
                      rotulo="Depois"
                      disabled={i === escolhidos.length - 1}
                      onClick={() => mover(i, 1)}
                    >
                      <IconArrowDown size={12} className="-rotate-90" />
                    </BotaoMini>
                  </>
                )}
                <BotaoMini
                  rotulo={`Tirar ${u?.nome ?? ""}`}
                  onClick={() => aoMudar(escolhidos.filter((x) => x !== id))}
                >
                  <IconX size={12} />
                </BotaoMini>
              </motion.span>
            );
          })}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-borda bg-superficie">
        <div className="flex items-center gap-2 border-b border-borda px-2.5">
          <IconSearch size={14} className="text-suave" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.currentTarget.value)}
            placeholder="Buscar pessoa pelo nome"
            className="h-8 flex-1 bg-transparent text-sm outline-none placeholder:text-suave/70"
          />
        </div>
        <div data-lenis-prevent className="max-h-36 overflow-y-auto p-1">
          {candidatos.length === 0 && (
            <p className="px-2 py-1.5 text-xs text-suave">
              Ninguém encontrado.
            </p>
          )}
          {candidatos.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => {
                aoMudar([...escolhidos, u.id]);
                setBusca("");
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-superficie-2"
            >
              <Avatar nome={u.nome} className="size-6 text-[9px]" />
              <span className="min-w-0 flex-1 truncate">
                {u.nome}{" "}
                <span className="text-xs text-suave">
                  · {PAPEL_PERFIL[u.perfil]}
                </span>
              </span>
              <span className="text-xs font-medium text-marca-500">
                + Adicionar
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-3">
        {faltando ? (
          <span className="text-xs font-medium text-rose-500">
            Escolha pelo menos uma pessoa para aprovar.
          </span>
        ) : (
          <span className="text-xs text-suave">
            {escolhidos.length > 1
              ? sequencial
                ? "Um de cada vez, nesta ordem."
                : "Todos recebem o pedido ao mesmo tempo."
              : " "}
          </span>
        )}
        {escolhidos.length > 1 && (
          <label className="flex items-center gap-2 text-xs text-suave">
            Um de cada vez
            <Interruptor
              rotulo="Um de cada vez"
              ligado={sequencial}
              aoMudar={aoMudarSequencial}
            />
          </label>
        )}
      </div>
    </div>
  );
}
