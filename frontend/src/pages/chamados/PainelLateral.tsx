import {
  IconCalendarEvent,
  IconChecklist,
  IconPencil,
} from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent, type ReactNode } from "react";

import { api } from "@/api/client";
import { useCadastroAtivo, useMatriz, useSubCategorias } from "@/api/opcoes";
import { Avatar } from "@/layout/MenuUsuario";
import type { ChamadoDetalhe } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Cartao } from "@/components/Pagina";
import { descreverAgendamento, ModalAgendar } from "@/pages/chamados/Agendar";
import {
  ModalPedirAprovacao,
  SecaoAprovacao,
} from "@/pages/chamados/Aprovacao";
import { useAtualizarChamado } from "@/pages/chamados/comum";
import { DetalheSla } from "@/pages/chamados/sla";
import { TagsChamado } from "@/pages/chamados/TagsChamado";
import { SeloPrioridade } from "@/pages/chamados/visual";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { formatarDataHora } from "@/ui/formato";
import { Modal } from "@/ui/Modal";
import { MOLA_VIVA } from "@/ui/movimento";
import { Selecao } from "@/ui/Selecao";

const NIVEIS = [
  { valor: 1, rotulo: "Baixa" },
  { valor: 2, rotulo: "Média" },
  { valor: 3, rotulo: "Alta" },
];

/** Linha "rótulo: valor". Sem valor, a linha nem aparece (menos ruído). */
function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  if (
    children === null ||
    children === undefined ||
    children === false ||
    children === ""
  )
    return null;
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-sm">
      <dt className="shrink-0 text-suave">{rotulo}</dt>
      <dd className="min-w-0 text-right break-words">{children}</dd>
    </div>
  );
}

function Secao({
  titulo,
  acao,
  children,
}: {
  titulo: string;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="px-5 py-4">
      <div className="mb-1.5 flex min-h-7 items-center justify-between">
        <h3 className="text-[11px] font-semibold tracking-wider text-suave uppercase">
          {titulo}
        </h3>
        {acao}
      </div>
      {children}
    </section>
  );
}

function ModalClassificacao({
  chamado,
  aberto,
  aoFechar,
}: {
  chamado: ChamadoDetalhe;
  aberto: boolean;
  aoFechar: () => void;
}) {
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const inicial = () => ({
    assunto: chamado.assunto,
    tipo_ocorrencia_id: chamado.tipo_ocorrencia?.id ?? null,
    categoria_id: chamado.categoria?.id ?? null,
    sub_categoria_id: chamado.sub_categoria?.id ?? null,
    tipo_id: chamado.tipo?.id ?? null,
    urgencia: chamado.urgencia,
  });
  const [f, setF] = useState(inicial);
  const [abertoAntes, setAbertoAntes] = useState(aberto);
  if (aberto !== abertoAntes) {
    // ao abrir de novo, começa dos valores atuais do chamado
    setAbertoAntes(aberto);
    if (aberto) setF(inicial());
  }

  const ocorrencias = useCadastroAtivo("tipos-ocorrencia", aberto);
  const categorias = useCadastroAtivo("categorias", aberto);
  const tipos = useCadastroAtivo("tipos", aberto);
  const subs = useSubCategorias(f.categoria_id);
  const matriz = useMatriz();
  const prioridade = matriz.data?.find(
    (m) => m.impacto === chamado.impacto && m.urgencia === f.urgencia,
  )?.prioridade;

  const salvar = useMutation({
    mutationFn: () =>
      api<ChamadoDetalhe>(`/chamados/${chamado.id}`, {
        metodo: "PATCH",
        corpo: f,
      }),
    onSuccess: async () => {
      await atualizar();
      aoFechar();
      avisar({ tipo: "sucesso", mensagem: "Classificação salva." });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível salvar",
        mensagem: e.message,
      }),
  });

  const id = (v: string) => (v ? Number(v) : null);

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Classificar chamado">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          salvar.mutate();
        }}
      >
        <Campo
          rotulo="Assunto"
          required
          maxLength={300}
          value={f.assunto}
          onChange={(e) => setF({ ...f, assunto: e.currentTarget.value })}
          data-autofocus
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Selecao
            rotulo="Tipo de ocorrência"
            vazio="—"
            value={f.tipo_ocorrencia_id ?? ""}
            onChange={(e) =>
              setF({ ...f, tipo_ocorrencia_id: id(e.currentTarget.value) })
            }
            opcoes={(ocorrencias.data ?? []).map((x) => ({
              valor: x.id,
              rotulo: x.nome,
            }))}
          />
          <Selecao
            rotulo="Tipo"
            vazio="—"
            value={f.tipo_id ?? ""}
            onChange={(e) => setF({ ...f, tipo_id: id(e.currentTarget.value) })}
            opcoes={(tipos.data ?? []).map((x) => ({
              valor: x.id,
              rotulo: x.nome,
            }))}
          />
          <Selecao
            rotulo="Categoria"
            vazio="—"
            value={f.categoria_id ?? ""}
            onChange={(e) =>
              setF({
                ...f,
                categoria_id: id(e.currentTarget.value),
                sub_categoria_id: null,
              })
            }
            opcoes={(categorias.data ?? []).map((x) => ({
              valor: x.id,
              rotulo: x.nome,
            }))}
          />
          <Selecao
            rotulo="Sub-categoria"
            vazio={f.categoria_id ? "—" : "Escolha a categoria"}
            disabled={!f.categoria_id}
            value={f.sub_categoria_id ?? ""}
            onChange={(e) =>
              setF({ ...f, sub_categoria_id: id(e.currentTarget.value) })
            }
            opcoes={(subs.data ?? []).map((x) => ({
              valor: x.id,
              rotulo: x.nome,
            }))}
          />
          <Selecao
            rotulo="Urgência"
            value={f.urgencia}
            onChange={(e) =>
              setF({ ...f, urgencia: Number(e.currentTarget.value) })
            }
            opcoes={NIVEIS}
          />
        </div>
        {/* prévia da prioridade: muda na hora quando a urgência muda */}
        <div className="flex items-center justify-between rounded-xl bg-superficie-2 px-3 py-2.5 text-sm">
          <span className="text-suave">Prioridade resultante</span>
          <AnimatePresence mode="wait" initial={false}>
            {prioridade && (
              <motion.span
                key={prioridade.id}
                initial={{ y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -8, opacity: 0 }}
                transition={MOLA_VIVA}
              >
                <SeloPrioridade prioridade={prioridade} />
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="flex justify-end gap-2">
          <Botao type="button" variante="fantasma" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao type="submit" carregando={salvar.isPending}>
            Salvar
          </Botao>
        </div>
      </form>
    </Modal>
  );
}

/** "Assumir": o operador pega o chamado para si (fica no topo da tela). */
export function BotaoAssumir({ chamado }: { chamado: ChamadoDetalhe }) {
  const { usuario, ehOperador } = useUsuario();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const assumir = useMutation({
    mutationFn: () =>
      api(`/chamados/${chamado.id}/assumir`, { metodo: "POST" }),
    onSuccess: async () => {
      await atualizar();
      avisar({
        tipo: "sucesso",
        mensagem: "Chamado assumido. Agora ele está com você.",
      });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível assumir",
        mensagem: e.message,
      }),
  });
  const encerrado =
    chamado.status.situacao === "F" || chamado.status.situacao === "C";
  if (!ehOperador || encerrado || chamado.operador?.id === usuario?.id)
    return null;
  return (
    <Botao
      carregando={assumir.isPending}
      onClick={() => assumir.mutate()}
      className="h-12 rounded-2xl px-6 text-base font-semibold"
    >
      Assumir chamado
    </Botao>
  );
}

/**
 * Detalhes do chamado num cartão só. Status e prioridade já estão no topo,
 * então não se repetem aqui; campos vazios não aparecem.
 */
export function PainelLateral({ chamado }: { chamado: ChamadoDetalhe }) {
  const { usuario, ehOperador } = useUsuario();
  const [classificando, setClassificando] = useState(false);
  const [agendando, setAgendando] = useState(false);
  const [pedindo, setPedindo] = useState(false);
  const encerrado =
    chamado.status.situacao === "F" || chamado.status.situacao === "C";
  const meu = chamado.operador?.id === usuario?.id;
  const classificado =
    chamado.tipo_ocorrencia ||
    chamado.categoria ||
    chamado.sub_categoria ||
    chamado.tipo;

  return (
    <Cartao className="divide-y divide-borda">
      <Secao titulo="Solicitante">
        <div className="flex items-center gap-3">
          <Avatar
            nome={chamado.solicitante.nome}
            className="from-sky-400 to-cyan-500"
          />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-medium">
              {chamado.solicitante.nome}
            </p>
            {chamado.unidade && (
              <p className="truncate text-xs text-suave">
                Unidade {chamado.unidade.codigo} · {chamado.unidade.nome}
              </p>
            )}
          </div>
        </div>
      </Secao>

      <Secao titulo="Quem atende">
        <dl>
          <Linha rotulo="Responsável">
            {chamado.operador ? (
              <span
                className={
                  meu
                    ? "font-medium text-marca-600 dark:text-marca-300"
                    : "font-medium"
                }
              >
                {meu ? "Você" : chamado.operador.nome}
              </span>
            ) : (
              <span className="text-amber-600 dark:text-amber-400">
                Ninguém ainda (na fila)
              </span>
            )}
          </Linha>
          <Linha rotulo="Equipe">
            {chamado.grupo?.nome ?? (
              <span className="text-suave">Sem equipe</span>
            )}
          </Linha>
          <Linha rotulo="Terceiro">{chamado.terceiro?.nome}</Linha>
          <Linha rotulo="Causa">{chamado.causa?.nome}</Linha>
        </dl>
      </Secao>

      {ehOperador && (
        <Secao titulo="Tags">
          <TagsChamado chamado={chamado} />
        </Secao>
      )}

      {chamado.sla_resumo && (
        <Secao
          titulo={`SLA · ${chamado.sla_resumo.nome.replace(/^SLA\s*/i, "")}`}
        >
          <DetalheSla resumo={chamado.sla_resumo} />
        </Secao>
      )}

      {(chamado.aprovacoes.length > 0 || (ehOperador && !encerrado)) && (
        <Secao
          titulo="Aprovação"
          acao={
            ehOperador &&
            !encerrado &&
            !chamado.aprovacoes.some((a) => a.decisao === null) && (
              <Botao
                tamanho="sm"
                variante="fantasma"
                icone={<IconChecklist size={14} />}
                onClick={() => setPedindo(true)}
              >
                {chamado.aprovacoes.length
                  ? "Pedir de novo"
                  : "Pedir aprovação"}
              </Botao>
            )
          }
        >
          <SecaoAprovacao chamado={chamado} podeCancelar={ehOperador} />
        </Secao>
      )}

      {ehOperador && (!encerrado || chamado.agendamento_inicio) && (
        <Secao
          titulo="Agendamento"
          acao={
            !encerrado && (
              <Botao
                tamanho="sm"
                variante="fantasma"
                icone={<IconCalendarEvent size={14} />}
                onClick={() => setAgendando(true)}
              >
                {chamado.agendamento_inicio ? "Remarcar" : "Agendar"}
              </Botao>
            )
          }
        >
          {chamado.agendamento_inicio ? (
            <p className="flex items-start gap-2.5 text-sm">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-marca-500/12 text-marca-500">
                <IconCalendarEvent size={16} />
              </span>
              <span className="first-letter:uppercase">
                {descreverAgendamento(
                  chamado.agendamento_inicio,
                  chamado.agendamento_fim,
                )}
              </span>
            </p>
          ) : (
            <p className="text-sm text-suave">Sem visita ou horário marcado.</p>
          )}
        </Secao>
      )}

      <Secao
        titulo="Classificação"
        acao={
          ehOperador && (
            <BotaoIcone
              rotulo="Editar classificação"
              onClick={() => setClassificando(true)}
              className="-mr-2 size-7"
            >
              <IconPencil size={14} />
            </BotaoIcone>
          )
        }
      >
        {classificado ? (
          <dl>
            <Linha rotulo="Ocorrência">{chamado.tipo_ocorrencia?.nome}</Linha>
            <Linha rotulo="Categoria">{chamado.categoria?.nome}</Linha>
            <Linha rotulo="Sub-categoria">{chamado.sub_categoria?.nome}</Linha>
            <Linha rotulo="Tipo">{chamado.tipo?.nome}</Linha>
            <Linha rotulo="Urgência">
              {NIVEIS[chamado.urgencia - 1]?.rotulo}
            </Linha>
          </dl>
        ) : (
          <p className="text-sm text-suave">
            Ainda não classificado.
            {ehOperador && (
              <button
                type="button"
                onClick={() => setClassificando(true)}
                className="ml-1 font-medium text-marca-600 hover:underline dark:text-marca-300"
              >
                Classificar
              </button>
            )}
          </p>
        )}
      </Secao>

      <Secao titulo="Datas">
        <dl>
          <Linha rotulo="Aberto">{formatarDataHora(chamado.criado_em)}</Linha>
          <Linha rotulo="Última atualização">
            {formatarDataHora(chamado.atualizado_em)}
          </Linha>
          <Linha rotulo="1ª resposta">
            {chamado.primeiro_atendimento_em &&
              formatarDataHora(chamado.primeiro_atendimento_em)}
          </Linha>
          <Linha rotulo="Agendado para">
            {!ehOperador &&
              chamado.agendamento_inicio &&
              descreverAgendamento(
                chamado.agendamento_inicio,
                chamado.agendamento_fim,
              )}
          </Linha>
          <Linha rotulo="Resolvido">
            {chamado.resolvido_em && (
              <>
                {formatarDataHora(chamado.resolvido_em)}
                {chamado.resolvido_primeiro_contato && (
                  <span className="block text-xs text-emerald-600 dark:text-emerald-400">
                    no 1º contato
                  </span>
                )}
              </>
            )}
          </Linha>
          <Linha rotulo="Cancelado">
            {chamado.cancelado_em && formatarDataHora(chamado.cancelado_em)}
          </Linha>
        </dl>
      </Secao>

      {ehOperador && (
        <ModalPedirAprovacao
          chamado={chamado}
          aberto={pedindo}
          aoFechar={() => setPedindo(false)}
        />
      )}
      {ehOperador && (
        <ModalAgendar
          chamado={chamado}
          aberto={agendando}
          aoFechar={() => setAgendando(false)}
        />
      )}
      {ehOperador && (
        <ModalClassificacao
          chamado={chamado}
          aberto={classificando}
          aoFechar={() => setClassificando(false)}
        />
      )}
    </Cartao>
  );
}
