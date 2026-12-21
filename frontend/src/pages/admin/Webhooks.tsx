/**
 * Webhooks de saída (só administrador): avisam outro sistema quando algo acontece num chamado.
 * Cadastro (URL, eventos), segredo da assinatura (aparece uma vez), registro de envios,
 * envio de teste e reenvio de uma entrega.
 */
import {
  IconKey,
  IconListDetails,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconSend,
  IconTrash,
  IconWebhook,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useState, type FormEvent } from "react";

import { api, ErroApi } from "@/api/client";
import type { EntregaWebhook, SituacaoEntrega, Webhook, WebhookCriado } from "@/api/tipos";
import { Confirmar } from "@/components/Confirmar";
import { ErroFormulario, EsqueletoLista, ListaVazia } from "@/components/Estados";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { SegredoUmaVez } from "@/components/SegredoUmaVez";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { Interruptor, Segmentado, Selo } from "@/ui/Controles";
import { formatarDataHora, tempoRelativo } from "@/ui/formato";
import { Modal } from "@/ui/Modal";
import { DURACAO, EASE_SAIDA } from "@/ui/movimento";

const NOME_EVENTO: Record<string, string> = {
  "chamado.criado": "Chamado aberto",
  "chamado.status": "Mudança de status",
  "chamado.transferido": "Transferência",
  "chamado.assumido": "Chamado assumido",
  "chamado.reaberto": "Chamado reaberto",
  "chamado.sla_violado": "SLA vencido",
  "chamado.resposta": "Nova resposta",
  "webhook.teste": "Teste",
};

const TOM_ENTREGA: Record<SituacaoEntrega, { texto: string; cor: "verde" | "amarelo" | "cinza" }> = {
  ENVIADA: { texto: "Enviada", cor: "verde" },
  PENDENTE: { texto: "Pendente", cor: "amarelo" },
  FALHA: { texto: "Falhou", cor: "cinza" },
};

/** Erros que pedem explicação a mais: 503 = falta configuração no servidor. */
function mensagem(erro: Error | null): string | null {
  if (!erro) return null;
  if (erro instanceof ErroApi && erro.status === 503)
    return `${erro.message} Peça para quem cuida do servidor configurar a chave dos segredos de webhook.`;
  return erro.message;
}

interface Formulario {
  nome: string;
  url: string;
  eventos: string[];
  ativo: boolean;
}

const VAZIO: Formulario = { nome: "", url: "", eventos: [], ativo: true };

export function Webhooks() {
  const queryClient = useQueryClient();
  const avisar = useAvisos();
  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState<Webhook | null>(null);
  const [form, setForm] = useState<Formulario>(VAZIO);
  const [segredo, setSegredo] = useState<string | null>(null);
  const [apagando, setApagando] = useState<Webhook | null>(null);
  const [trocando, setTrocando] = useState<Webhook | null>(null);
  const [vendoEntregas, setVendoEntregas] = useState<Webhook | null>(null);

  const webhooks = useQuery({ queryKey: ["webhooks"], queryFn: () => api<Webhook[]>("/webhooks") });
  const eventos = useQuery({ queryKey: ["webhooks", "eventos"], queryFn: () => api<string[]>("/webhooks/eventos"), staleTime: Infinity });
  const atualizar = () => queryClient.invalidateQueries({ queryKey: ["webhooks"] });

  const salvar = useMutation({
    mutationFn: ({ id, corpo }: { id?: number; corpo: Partial<Formulario> }): Promise<Webhook | WebhookCriado> =>
      id ? api<Webhook>(`/webhooks/${id}`, { metodo: "PATCH", corpo }) : api<WebhookCriado>("/webhooks", { metodo: "POST", corpo }),
    onSettled: atualizar,
  });

  const trocarSegredo = useMutation({
    mutationFn: (w: Webhook) => api<WebhookCriado>(`/webhooks/${w.id}/segredo`, { metodo: "POST" }),
    onSuccess: (w) => {
      setTrocando(null);
      setSegredo(w.segredo);
    },
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível trocar o segredo", mensagem: mensagem(erro) ?? "" }),
  });

  const apagar = useMutation({
    mutationFn: (w: Webhook) => api(`/webhooks/${w.id}`, { metodo: "DELETE" }),
    onSuccess: (_r, w) => {
      setApagando(null);
      avisar({ tipo: "info", mensagem: `Webhook “${w.nome}” apagado.` });
    },
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível apagar", mensagem: erro.message }),
    onSettled: atualizar,
  });

  function abrir(w: Webhook | null) {
    setEditando(w);
    setForm(w ? { nome: w.nome, url: w.url, eventos: w.eventos, ativo: w.ativo } : VAZIO);
    salvar.reset();
    setModal(true);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    salvar.mutate(
      { id: editando?.id, corpo: { nome: form.nome.trim(), url: form.url.trim(), eventos: form.eventos, ativo: form.ativo } },
      {
        onSuccess: (w) => {
          setModal(false);
          if ("segredo" in w) setSegredo(w.segredo);
          else avisar({ tipo: "sucesso", mensagem: `Webhook “${w.nome}” salvo.` });
        },
      },
    );
  }

  function alternarAtivo(w: Webhook, ativo: boolean) {
    salvar.mutate(
      { id: w.id, corpo: { ativo } },
      {
        onSuccess: () => avisar({ tipo: "info", mensagem: ativo ? `“${w.nome}” volta a receber eventos.` : `“${w.nome}” pausado.` }),
        onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível salvar", mensagem: erro.message }),
      },
    );
  }

  const alternarEvento = (ev: string) =>
    setForm((f) => ({ ...f, eventos: f.eventos.includes(ev) ? f.eventos.filter((x) => x !== ev) : [...f.eventos, ev] }));

  const lista = webhooks.data ?? [];
  const valido = form.nome.trim() && /^https?:\/\/\S+$/i.test(form.url.trim()) && form.eventos.length > 0;

  return (
    <Pagina
      titulo="Webhooks"
      descricao="Avisam outro sistema (por HTTP) quando algo acontece nos chamados. Cada envio é assinado com o segredo do webhook."
      acoes={
        <Botao icone={<IconPlus size={16} />} onClick={() => abrir(null)}>
          Novo webhook
        </Botao>
      }
    >
      <Bloco>
        {webhooks.error ? (
          <ErroCarregar erro={webhooks.error} />
        ) : (
          <Cartao className="overflow-x-auto">
            {webhooks.isPending ? (
              <EsqueletoLista />
            ) : lista.length === 0 ? (
              <ListaVazia icone={IconWebhook} titulo="Nenhum webhook cadastrado" texto="Cadastre a URL de um sistema para ele ser avisado dos eventos dos chamados." />
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-borda text-left text-xs text-suave">
                    <th className="px-5 py-3 font-medium">Webhook</th>
                    <th className="hidden px-5 py-3 font-medium md:table-cell">Eventos</th>
                    <th className="px-5 py-3 text-right font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((w, i) => (
                    <motion.tr
                      key={w.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0, transition: { duration: DURACAO.entrada, ease: EASE_SAIDA, delay: Math.min(i, 10) * 0.03 } }}
                      className="group border-b border-borda last:border-0 hover:bg-superficie-2/60"
                    >
                      <td className="max-w-0 px-5 py-3">
                        <span className={cn("block truncate font-medium", !w.ativo && "text-suave")}>{w.nome}</span>
                        <span className="block truncate font-mono text-xs text-suave" title={w.url}>
                          {w.url}
                        </span>
                      </td>
                      <td className="hidden px-5 py-3 md:table-cell">
                        <span className="flex flex-wrap gap-1">
                          {w.eventos.map((ev) => (
                            <span key={ev} className="rounded-md bg-superficie-2 px-1.5 py-0.5 text-xs" title={ev}>
                              {NOME_EVENTO[ev] ?? ev}
                            </span>
                          ))}
                        </span>
                      </td>
                      <td className="px-5 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <BotaoIcone rotulo={`Envios de ${w.nome}`} onClick={() => setVendoEntregas(w)} className="size-8">
                            <IconListDetails size={16} />
                          </BotaoIcone>
                          <BotaoIcone rotulo={`Editar ${w.nome}`} onClick={() => abrir(w)} className="size-8">
                            <IconPencil size={16} />
                          </BotaoIcone>
                          <BotaoIcone rotulo={`Trocar o segredo de ${w.nome}`} onClick={() => setTrocando(w)} className="size-8">
                            <IconKey size={16} />
                          </BotaoIcone>
                          <BotaoIcone
                            rotulo={`Apagar ${w.nome}`}
                            onClick={() => setApagando(w)}
                            className="size-8 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <IconTrash size={16} />
                          </BotaoIcone>
                          <span className="ml-1">
                            <Interruptor ligado={w.ativo} aoMudar={(v) => alternarAtivo(w, v)} rotulo={w.ativo ? `Pausar ${w.nome}` : `Ativar ${w.nome}`} />
                          </span>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            )}
          </Cartao>
        )}
      </Bloco>

      <Modal aberto={modal} aoFechar={() => setModal(false)} titulo={editando ? `Editar ${editando.nome}` : "Novo webhook"} largura="lg">
        <form onSubmit={enviar} className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.currentTarget.value })} required maxLength={100} data-autofocus />
            <Campo
              rotulo="URL que recebe os avisos"
              type="url"
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.currentTarget.value })}
              required
              maxLength={500}
              placeholder="https://sistema.exemplo.com/webhook"
            />
          </div>
          <fieldset>
            <legend className="mb-2 text-xs font-medium text-suave">
              Eventos <span className="text-marca-400">*</span>
            </legend>
            {eventos.error ? (
              <ErroFormulario mensagem={eventos.error.message} />
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {(eventos.data ?? []).map((ev) => (
                  <label
                    key={ev}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition-colors",
                      form.eventos.includes(ev) ? "border-marca-500/70 bg-marca-500/8" : "border-borda hover:border-borda-forte",
                    )}
                  >
                    <input type="checkbox" checked={form.eventos.includes(ev)} onChange={() => alternarEvento(ev)} className="accent-marca-500" />
                    <span>
                      <span className="block">{NOME_EVENTO[ev] ?? ev}</span>
                      <span className="block font-mono text-[11px] text-suave">{ev}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <label className="flex items-center gap-3 text-sm">
            <Interruptor ligado={form.ativo} aoMudar={(v) => setForm({ ...form, ativo: v })} rotulo="Ativo" />
            Ativo (recebe os eventos)
          </label>
          {!editando && <p className="text-xs text-suave">Ao criar, o segredo da assinatura aparece uma única vez. Guarde-o no sistema que recebe os avisos.</p>}
          <ErroFormulario mensagem={mensagem(salvar.error)} />
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="fantasma" onClick={() => setModal(false)}>
              Cancelar
            </Botao>
            <Botao type="submit" carregando={salvar.isPending} disabled={!valido}>
              {editando ? "Salvar" : "Criar webhook"}
            </Botao>
          </div>
        </form>
      </Modal>

      <SegredoUmaVez
        titulo="Segredo do webhook"
        segredo={segredo}
        explicacao="Use-o no sistema que recebe os avisos para conferir a assinatura de cada envio. Se perder, troque o segredo."
        aoFechar={() => setSegredo(null)}
      />

      <Confirmar
        aberto={trocando !== null}
        titulo="Trocar o segredo?"
        rotuloAcao="Trocar segredo"
        icone={<IconKey size={15} />}
        carregando={trocarSegredo.isPending}
        aoConfirmar={() => trocando && !trocarSegredo.isPending && trocarSegredo.mutate(trocando)}
        aoFechar={() => setTrocando(null)}
      >
        <p>O segredo atual de <strong className="font-medium">“{trocando?.nome}”</strong> deixa de valer na hora.</p>
        <p className="mt-2 text-suave">O sistema que recebe os avisos precisa ser atualizado com o novo segredo.</p>
      </Confirmar>

      <Confirmar
        aberto={apagando !== null}
        titulo="Apagar webhook?"
        rotuloAcao="Apagar"
        icone={<IconTrash size={15} />}
        carregando={apagar.isPending}
        aoConfirmar={() => apagando && !apagar.isPending && apagar.mutate(apagando)}
        aoFechar={() => setApagando(null)}
      >
        <p><strong className="font-medium">“{apagando?.nome}”</strong> e o registro de envios dele serão apagados de vez.</p>
        <p className="mt-2 text-suave">Para só parar os envios por um tempo, use o interruptor.</p>
      </Confirmar>

      <ModalEntregas webhook={vendoEntregas} aoFechar={() => setVendoEntregas(null)} />
    </Pagina>
  );
}

/* ---------------- Registro de envios ---------------- */

type FiltroEntrega = SituacaoEntrega | "todas";

function ModalEntregas({ webhook, aoFechar }: { webhook: Webhook | null; aoFechar: () => void }) {
  const queryClient = useQueryClient();
  const avisar = useAvisos();
  const [filtro, setFiltro] = useState<FiltroEntrega>("todas");
  const chave = ["webhooks", webhook?.id, "entregas", filtro];

  const entregas = useQuery({
    queryKey: chave,
    queryFn: () => api<EntregaWebhook[]>(`/webhooks/${webhook!.id}/entregas`, { params: { situacao: filtro === "todas" ? undefined : filtro, limite: 100 } }),
    enabled: webhook !== null,
  });
  const atualizar = () => queryClient.invalidateQueries({ queryKey: ["webhooks", webhook?.id, "entregas"] });

  function resultado(e: EntregaWebhook) {
    if (e.situacao === "ENVIADA") avisar({ tipo: "sucesso", mensagem: `Entregue (HTTP ${e.http_status ?? "?"}).` });
    else avisar({ tipo: "erro", titulo: "O destino não aceitou", mensagem: e.erro ?? `HTTP ${e.http_status ?? "sem resposta"}` });
  }

  const testar = useMutation({
    mutationFn: () => api<EntregaWebhook>(`/webhooks/${webhook!.id}/testar`, { metodo: "POST" }),
    onSuccess: resultado,
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível testar", mensagem: erro.message }),
    onSettled: atualizar,
  });
  const reenviar = useMutation({
    mutationFn: (e: EntregaWebhook) => api<EntregaWebhook>(`/webhooks/entregas/${e.id}/reenviar`, { metodo: "POST" }),
    onSuccess: resultado,
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível reenviar", mensagem: erro.message }),
    onSettled: atualizar,
  });

  const lista = entregas.data ?? [];

  return (
    <Modal aberto={webhook !== null} aoFechar={aoFechar} titulo={`Envios · ${webhook?.nome ?? ""}`} largura="xl">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Segmentado
            rotulo="Situação do envio"
            valor={filtro}
            aoMudar={setFiltro}
            opcoes={[
              { valor: "todas", rotulo: "Todos" },
              { valor: "FALHA", rotulo: "Falharam" },
              { valor: "PENDENTE", rotulo: "Pendentes" },
              { valor: "ENVIADA", rotulo: "Enviados" },
            ]}
          />
          <div className="ml-auto flex items-center gap-2">
            <BotaoIcone rotulo="Atualizar" onClick={() => entregas.refetch()}>
              <IconRefresh size={17} className={cn(entregas.isFetching && "animate-spin")} />
            </BotaoIcone>
            <Botao tamanho="sm" variante="secundario" icone={<IconSend size={14} />} carregando={testar.isPending} onClick={() => testar.mutate()}>
              Enviar teste
            </Botao>
          </div>
        </div>

        {entregas.error ? (
          <ErroCarregar erro={entregas.error} />
        ) : entregas.isPending ? (
          <EsqueletoLista linhas={3} />
        ) : lista.length === 0 ? (
          <ListaVazia icone={IconSend} titulo="Nenhum envio por aqui" texto="Use “Enviar teste” para conferir se o destino recebe." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-borda">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-borda text-left text-xs text-suave">
                  <th className="px-4 py-2.5 font-medium">Evento</th>
                  <th className="px-4 py-2.5 font-medium">Situação</th>
                  <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Resposta</th>
                  <th className="px-4 py-2.5 text-right font-medium">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.map((e) => (
                  <tr key={e.id} className="border-b border-borda align-top last:border-0">
                    <td className="px-4 py-2.5">
                      <span className="block">{NOME_EVENTO[e.evento] ?? e.evento}</span>
                      <span className="block text-xs text-suave" title={formatarDataHora(e.criado_em)}>
                        {tempoRelativo(e.criado_em)} · {e.tentativas} {e.tentativas === 1 ? "tentativa" : "tentativas"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <Selo cor={TOM_ENTREGA[e.situacao].cor} ponto>
                        {TOM_ENTREGA[e.situacao].texto}
                      </Selo>
                      {e.situacao === "PENDENTE" && e.proxima_tentativa_em && (
                        <span className="mt-1 block text-xs text-suave">próxima: {formatarDataHora(e.proxima_tentativa_em)}</span>
                      )}
                    </td>
                    <td className="hidden max-w-xs px-4 py-2.5 text-xs text-suave sm:table-cell">
                      {e.http_status && <span className="block font-mono">HTTP {e.http_status}</span>}
                      {e.erro && (
                        <span className="line-clamp-2 block break-words" title={e.erro}>
                          {e.erro}
                        </span>
                      )}
                      {!e.http_status && !e.erro && "—"}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Botao
                        tamanho="sm"
                        variante="fantasma"
                        icone={<IconRefresh size={14} />}
                        carregando={reenviar.isPending && reenviar.variables?.id === e.id}
                        disabled={reenviar.isPending}
                        onClick={() => reenviar.mutate(e)}
                      >
                        Reenviar
                      </Botao>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}
