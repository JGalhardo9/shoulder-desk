/**
 * Tarefas agendadas (só administrador): ações automáticas sobre chamados parados.
 * - FECHAR: chamados num status, sem movimentação há N dias, são encerrados (finalizado ou cancelado).
 * - LEMBRETE: avisa no sino quem atende os chamados parados (uma vez por "parada").
 * O servidor roda cada tarefa no intervalo escolhido; aqui também dá para rodar na hora.
 */
import { IconAlarm, IconPencil, IconPlayerPlay, IconPlus, IconTrash } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useState, type FormEvent } from "react";

import { api } from "@/api/client";
import { useCadastroAtivo, useCausas, useStatus } from "@/api/opcoes";
import type { AcaoTarefa, ExecucaoTarefa, TarefaAgendada } from "@/api/tipos";
import { Confirmar } from "@/components/Confirmar";
import { ErroFormulario, EsqueletoLista, ListaVazia } from "@/components/Estados";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { Interruptor, Segmentado, Selo } from "@/ui/Controles";
import { formatarDataHora, formatarMinutos, tempoRelativo } from "@/ui/formato";
import { Modal } from "@/ui/Modal";
import { DURACAO, EASE_SAIDA } from "@/ui/movimento";
import { AreaTexto, Entrada, Selecao } from "@/ui/Selecao";

const INTERVALOS = [
  { valor: "15", rotulo: "A cada 15 minutos" },
  { valor: "60", rotulo: "A cada hora" },
  { valor: "360", rotulo: "A cada 6 horas" },
  { valor: "1440", rotulo: "Uma vez por dia" },
];

interface Formulario {
  nome: string;
  ativo: boolean;
  acao: AcaoTarefa;
  status_id: string;
  grupo_id: string;
  dias_parado: string;
  status_destino_id: string;
  causa_id: string;
  mensagem: string;
  limite_por_execucao: string;
  intervalo_minutos: string;
}

const VAZIO: Formulario = {
  nome: "",
  ativo: true,
  acao: "LEMBRETE",
  status_id: "",
  grupo_id: "",
  dias_parado: "3",
  status_destino_id: "",
  causa_id: "",
  mensagem: "",
  limite_por_execucao: "50",
  intervalo_minutos: "60",
};

const numero = (v: string) => (v ? Number(v) : null);

function descrever(t: TarefaAgendada): string {
  const onde = `em “${t.status.nome}”${t.grupo ? ` da equipe ${t.grupo.nome}` : ""}`;
  const dias = `${t.dias_parado} ${t.dias_parado === 1 ? "dia" : "dias"}`;
  return t.acao === "FECHAR"
    ? `Fecha (→ ${t.status_destino?.nome ?? "?"}) chamados ${onde} parados há ${dias}.`
    : `Lembra quem atende os chamados ${onde} parados há ${dias}.`;
}

export function TarefasAgendadas() {
  const queryClient = useQueryClient();
  const avisar = useAvisos();
  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState<TarefaAgendada | null>(null);
  const [form, setForm] = useState<Formulario>(VAZIO);
  const [apagando, setApagando] = useState<TarefaAgendada | null>(null);

  const tarefas = useQuery({ queryKey: ["tarefas-agendadas"], queryFn: () => api<TarefaAgendada[]>("/tarefas-agendadas") });
  const status = useStatus();
  const grupos = useCadastroAtivo("grupos");
  const causas = useCausas();
  const atualizar = () => queryClient.invalidateQueries({ queryKey: ["tarefas-agendadas"] });

  const salvar = useMutation({
    mutationFn: ({ id, corpo }: { id?: number; corpo: Record<string, unknown> }) =>
      id
        ? api<TarefaAgendada>(`/tarefas-agendadas/${id}`, { metodo: "PATCH", corpo })
        : api<TarefaAgendada>("/tarefas-agendadas", { metodo: "POST", corpo }),
    onSettled: atualizar,
  });

  const executar = useMutation({
    mutationFn: (t: TarefaAgendada) => api<ExecucaoTarefa>(`/tarefas-agendadas/${t.id}/executar`, { metodo: "POST" }),
    onSuccess: (r, t) =>
      avisar({
        tipo: r.erros ? "erro" : "sucesso",
        titulo: `“${t.nome}” executada`,
        mensagem: `${r.tratados} de ${r.analisados} chamados tratados${r.erros ? `, ${r.erros} com erro` : ""}.`,
      }),
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível executar", mensagem: erro.message }),
    onSettled: atualizar,
  });

  const apagar = useMutation({
    mutationFn: (t: TarefaAgendada) => api(`/tarefas-agendadas/${t.id}`, { metodo: "DELETE" }),
    onSuccess: (_r, t) => {
      setApagando(null);
      avisar({ tipo: "info", mensagem: `Tarefa “${t.nome}” apagada.` });
    },
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível apagar", mensagem: erro.message }),
    onSettled: atualizar,
  });

  function abrir(t: TarefaAgendada | null) {
    setEditando(t);
    setForm(
      t
        ? {
            nome: t.nome,
            ativo: t.ativo,
            acao: t.acao,
            status_id: String(t.status.id),
            grupo_id: t.grupo ? String(t.grupo.id) : "",
            dias_parado: String(t.dias_parado),
            status_destino_id: t.status_destino ? String(t.status_destino.id) : "",
            causa_id: t.causa ? String(t.causa.id) : "",
            mensagem: t.mensagem ?? "",
            limite_por_execucao: String(t.limite_por_execucao),
            intervalo_minutos: String(t.intervalo_minutos),
          }
        : VAZIO,
    );
    salvar.reset();
    setModal(true);
  }

  const todosStatus = status.data ?? [];
  const abertos = todosStatus.filter((s) => s.situacao === "A" || s.situacao === "P");
  const encerrados = todosStatus.filter((s) => s.situacao === "F" || s.situacao === "C");
  const destino = todosStatus.find((s) => String(s.id) === form.status_destino_id);
  const pedeCausa = form.acao === "FECHAR" && destino?.situacao === "F";

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (salvar.isPending) return;
    const fechar = form.acao === "FECHAR";
    const corpo = {
      nome: form.nome.trim(),
      ativo: form.ativo,
      acao: form.acao,
      status_id: Number(form.status_id),
      grupo_id: numero(form.grupo_id),
      dias_parado: Number(form.dias_parado),
      status_destino_id: fechar ? numero(form.status_destino_id) : null,
      causa_id: pedeCausa ? numero(form.causa_id) : null,
      mensagem: form.mensagem.trim() || null,
      limite_por_execucao: Number(form.limite_por_execucao),
      intervalo_minutos: Number(form.intervalo_minutos),
    };
    salvar.mutate(
      { id: editando?.id, corpo },
      {
        onSuccess: (t) => {
          setModal(false);
          avisar({ tipo: "sucesso", mensagem: editando ? `Tarefa “${t.nome}” salva.` : `Tarefa “${t.nome}” criada.` });
        },
      },
    );
  }

  function alternarAtivo(t: TarefaAgendada, ativo: boolean) {
    salvar.mutate(
      { id: t.id, corpo: { ativo } },
      {
        onSuccess: () => avisar({ tipo: "info", mensagem: ativo ? `“${t.nome}” ligada.` : `“${t.nome}” pausada.` }),
        onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível salvar", mensagem: erro.message }),
      },
    );
  }

  const dias = Number(form.dias_parado);
  const limite = Number(form.limite_por_execucao);
  const valido =
    form.nome.trim() &&
    form.status_id &&
    Number.isInteger(dias) && dias >= 1 && dias <= 3650 &&
    Number.isInteger(limite) && limite >= 1 && limite <= 500 &&
    (form.acao === "LEMBRETE" || (form.status_destino_id && (!pedeCausa || form.causa_id)));
  const lista = tarefas.data ?? [];
  const intervalos = INTERVALOS.some((i) => i.valor === form.intervalo_minutos)
    ? INTERVALOS
    : [...INTERVALOS, { valor: form.intervalo_minutos, rotulo: `A cada ${formatarMinutos(Number(form.intervalo_minutos))}` }];

  return (
    <Pagina
      titulo="Tarefas agendadas"
      descricao="Regras que rodam sozinhas sobre chamados parados: lembrar quem atende ou encerrar depois de alguns dias sem retorno."
      acoes={
        <Botao icone={<IconPlus size={16} />} onClick={() => abrir(null)}>
          Nova tarefa
        </Botao>
      }
    >
      <Bloco>
        {tarefas.error ? (
          <ErroCarregar erro={tarefas.error} />
        ) : (
          <Cartao className="overflow-x-auto">
            {tarefas.isPending ? (
              <EsqueletoLista />
            ) : lista.length === 0 ? (
              <ListaVazia icone={IconAlarm} titulo="Nenhuma tarefa agendada" texto="Crie um lembrete para chamados esquecidos ou o encerramento automático de quem não respondeu." />
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-borda text-left text-xs text-suave">
                    <th className="px-5 py-3 font-medium">Tarefa</th>
                    <th className="hidden px-5 py-3 font-medium lg:table-cell">Última execução</th>
                    <th className="px-5 py-3 text-right font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((t, i) => (
                    <motion.tr
                      key={t.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0, transition: { duration: DURACAO.entrada, ease: EASE_SAIDA, delay: Math.min(i, 10) * 0.03 } }}
                      className="group border-b border-borda align-top last:border-0 hover:bg-superficie-2/60"
                    >
                      <td className="px-5 py-3">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={cn("font-medium", !t.ativo && "text-suave")}>{t.nome}</span>
                          <Selo cor={t.acao === "FECHAR" ? "amarelo" : "marca"}>{t.acao === "FECHAR" ? "Fechar" : "Lembrete"}</Selo>
                          {!t.ativo && <Selo>pausada</Selo>}
                        </span>
                        <span className="mt-1 block text-xs text-suave">{descrever(t)}</span>
                        <span className="mt-0.5 block text-xs text-suave">
                          A cada {formatarMinutos(t.intervalo_minutos)} · até {t.limite_por_execucao} por vez
                          {t.ativo && t.proxima_execucao_em && <> · próxima {formatarDataHora(t.proxima_execucao_em)}</>}
                        </span>
                      </td>
                      <td className="hidden px-5 py-3 text-xs lg:table-cell">
                        {t.ultima_execucao_em ? (
                          <>
                            <span className="block" title={formatarDataHora(t.ultima_execucao_em)}>
                              {tempoRelativo(t.ultima_execucao_em)}
                            </span>
                            <span className="block text-suave">
                              {t.ultima_quantidade ?? 0} {t.ultima_quantidade === 1 ? "chamado tratado" : "chamados tratados"}
                            </span>
                          </>
                        ) : (
                          <span className="text-suave">Ainda não rodou</span>
                        )}
                        {t.ultimo_erro && (
                          <span className="mt-1 line-clamp-2 block text-rose-600 dark:text-rose-300" title={t.ultimo_erro}>
                            {t.ultimo_erro}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <BotaoIcone
                            rotulo={`Executar ${t.nome} agora`}
                            onClick={() => !executar.isPending && executar.mutate(t)}
                            disabled={executar.isPending}
                            className="size-8"
                          >
                            <IconPlayerPlay size={16} className={cn(executar.isPending && executar.variables?.id === t.id && "animate-pulse")} />
                          </BotaoIcone>
                          <BotaoIcone rotulo={`Editar ${t.nome}`} onClick={() => abrir(t)} className="size-8">
                            <IconPencil size={16} />
                          </BotaoIcone>
                          <BotaoIcone
                            rotulo={`Apagar ${t.nome}`}
                            onClick={() => setApagando(t)}
                            className="size-8 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <IconTrash size={16} />
                          </BotaoIcone>
                          <span className="ml-1">
                            <Interruptor ligado={t.ativo} aoMudar={(v) => alternarAtivo(t, v)} rotulo={t.ativo ? `Pausar ${t.nome}` : `Ligar ${t.nome}`} />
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

      <Modal aberto={modal} aoFechar={() => setModal(false)} titulo={editando ? `Editar ${editando.nome}` : "Nova tarefa agendada"} largura="lg">
        <form onSubmit={enviar} className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <Campo
              rotulo="Nome"
              className="min-w-0 flex-1"
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.currentTarget.value })}
              required
              maxLength={150}
              placeholder="Ex.: Fechar aguardando retorno há 7 dias"
              data-autofocus
            />
            <Segmentado
              rotulo="O que fazer"
              valor={form.acao}
              aoMudar={(acao) => setForm({ ...form, acao })}
              opcoes={[
                { valor: "LEMBRETE", rotulo: "Lembrar" },
                { valor: "FECHAR", rotulo: "Fechar" },
              ]}
            />
          </div>

          <fieldset className="grid gap-4 sm:grid-cols-3">
            <legend className="mb-2 text-xs font-medium text-suave">Quais chamados</legend>
            <Selecao
              rotulo="No status"
              required
              vazio="Escolha…"
              value={form.status_id}
              onChange={(e) => setForm({ ...form, status_id: e.currentTarget.value })}
              opcoes={abertos.map((s) => ({ valor: s.id, rotulo: s.nome }))}
            />
            <Selecao
              rotulo="Da equipe"
              vazio="Todas as equipes"
              value={form.grupo_id}
              onChange={(e) => setForm({ ...form, grupo_id: e.currentTarget.value })}
              opcoes={(grupos.data ?? []).map((g) => ({ valor: g.id, rotulo: g.nome }))}
            />
            <Entrada
              rotulo="Parados há (dias)"
              type="number"
              min={1}
              max={3650}
              required
              value={form.dias_parado}
              onChange={(e) => setForm({ ...form, dias_parado: e.currentTarget.value })}
            />
          </fieldset>

          {form.acao === "FECHAR" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Selecao
                rotulo="Mudar para"
                required
                vazio="Escolha…"
                value={form.status_destino_id}
                onChange={(e) => setForm({ ...form, status_destino_id: e.currentTarget.value })}
                opcoes={encerrados.map((s) => ({ valor: s.id, rotulo: s.nome }))}
              />
              {pedeCausa && (
                <Selecao
                  rotulo="Causa"
                  required
                  vazio="Escolha…"
                  value={form.causa_id}
                  onChange={(e) => setForm({ ...form, causa_id: e.currentTarget.value })}
                  opcoes={(causas.data ?? []).filter((c) => c.ativo).map((c) => ({ valor: c.id, rotulo: c.nome }))}
                />
              )}
            </div>
          )}

          <AreaTexto
            rotulo={form.acao === "FECHAR" ? "Resposta ao solicitante (opcional)" : "Texto do aviso (opcional)"}
            maxLength={500}
            rows={2}
            value={form.mensagem}
            onChange={(e) => setForm({ ...form, mensagem: e.currentTarget.value })}
            placeholder={form.acao === "FECHAR" ? "Padrão: Encerrado automaticamente: ficou N dias sem retorno." : "Padrão: Chamado parado há N dias em “status”"}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Selecao rotulo="Rodar" value={form.intervalo_minutos} onChange={(e) => setForm({ ...form, intervalo_minutos: e.currentTarget.value })} opcoes={intervalos} />
            <Entrada
              rotulo="No máximo, chamados por vez"
              type="number"
              min={1}
              max={500}
              required
              value={form.limite_por_execucao}
              onChange={(e) => setForm({ ...form, limite_por_execucao: e.currentTarget.value })}
            />
          </div>

          <label className="flex items-center gap-3 text-sm">
            <Interruptor ligado={form.ativo} aoMudar={(v) => setForm({ ...form, ativo: v })} rotulo="Ligada" />
            Ligada (roda sozinha no intervalo escolhido)
          </label>

          <ErroFormulario mensagem={salvar.error?.message} />
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="fantasma" onClick={() => setModal(false)}>
              Cancelar
            </Botao>
            <Botao type="submit" carregando={salvar.isPending} disabled={!valido}>
              {editando ? "Salvar" : "Criar tarefa"}
            </Botao>
          </div>
        </form>
      </Modal>

      <Confirmar
        aberto={apagando !== null}
        titulo="Apagar tarefa?"
        rotuloAcao="Apagar"
        icone={<IconTrash size={15} />}
        carregando={apagar.isPending}
        aoConfirmar={() => apagando && !apagar.isPending && apagar.mutate(apagando)}
        aoFechar={() => setApagando(null)}
      >
        <p><strong className="font-medium">“{apagando?.nome}”</strong> para de rodar e é apagada de vez.</p>
        <p className="mt-2 text-suave">O que ela já fez nos chamados continua no histórico deles. Para só parar por um tempo, use o interruptor.</p>
      </Confirmar>
    </Pagina>
  );
}
