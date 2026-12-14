import { IconHandGrab, IconPencil } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent, type ReactNode } from "react";

import { api } from "@/api/client";
import { useCadastroAtivo, useMatriz, useSubCategorias } from "@/api/opcoes";
import type { ChamadoDetalhe } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Cartao } from "@/components/Pagina";
import { useAtualizarChamado } from "@/pages/chamados/comum";
import { SeloPrioridade, SeloStatus } from "@/pages/chamados/visual";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { formatarDataHora } from "@/ui/formato";
import { Modal } from "@/ui/Modal";
import { MOLA_VIVA } from "@/ui/movimento";
import { Selecao } from "@/ui/Selecao";

const NIVEIS = [
  { valor: 1, rotulo: "1 · Baixo(a)" },
  { valor: 2, rotulo: "2 · Médio(a)" },
  { valor: 3, rotulo: "3 · Alto(a)" },
];

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] items-baseline gap-3 py-1.5 text-sm">
      <dt className="text-xs text-suave">{rotulo}</dt>
      <dd className="min-w-0 break-words">{children ?? <span className="text-suave">—</span>}</dd>
    </div>
  );
}

function Secao({ titulo, acao, children }: { titulo: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <Cartao className="p-4">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-xs font-semibold tracking-wider text-suave uppercase">{titulo}</h3>
        {acao}
      </div>
      <dl>{children}</dl>
    </Cartao>
  );
}

function ModalClassificacao({ chamado, aberto, aoFechar }: { chamado: ChamadoDetalhe; aberto: boolean; aoFechar: () => void }) {
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const inicial = () => ({
    assunto: chamado.assunto,
    tipo_ocorrencia_id: chamado.tipo_ocorrencia?.id ?? null,
    categoria_id: chamado.categoria?.id ?? null,
    sub_categoria_id: chamado.sub_categoria?.id ?? null,
    tipo_id: chamado.tipo?.id ?? null,
    impacto: chamado.impacto,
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
  const prioridade = matriz.data?.find((m) => m.impacto === f.impacto && m.urgencia === f.urgencia)?.prioridade;

  const salvar = useMutation({
    mutationFn: () => api<ChamadoDetalhe>(`/chamados/${chamado.id}`, { metodo: "PATCH", corpo: f }),
    onSuccess: async () => {
      await atualizar();
      aoFechar();
      avisar({ tipo: "sucesso", mensagem: "Classificação salva." });
    },
    onError: (e) => avisar({ tipo: "erro", titulo: "Não foi possível salvar", mensagem: e.message }),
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
        <Campo rotulo="Assunto" required maxLength={300} value={f.assunto} onChange={(e) => setF({ ...f, assunto: e.currentTarget.value })} data-autofocus />
        <div className="grid gap-3 sm:grid-cols-2">
          <Selecao rotulo="Tipo de ocorrência" vazio="—" value={f.tipo_ocorrencia_id ?? ""} onChange={(e) => setF({ ...f, tipo_ocorrencia_id: id(e.currentTarget.value) })} opcoes={(ocorrencias.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
          <Selecao rotulo="Tipo" vazio="—" value={f.tipo_id ?? ""} onChange={(e) => setF({ ...f, tipo_id: id(e.currentTarget.value) })} opcoes={(tipos.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
          <Selecao rotulo="Categoria" vazio="—" value={f.categoria_id ?? ""} onChange={(e) => setF({ ...f, categoria_id: id(e.currentTarget.value), sub_categoria_id: null })} opcoes={(categorias.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
          <Selecao rotulo="Sub-categoria" vazio={f.categoria_id ? "—" : "Escolha a categoria"} disabled={!f.categoria_id} value={f.sub_categoria_id ?? ""} onChange={(e) => setF({ ...f, sub_categoria_id: id(e.currentTarget.value) })} opcoes={(subs.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
          <Selecao rotulo="Impacto" value={f.impacto} onChange={(e) => setF({ ...f, impacto: Number(e.currentTarget.value) })} opcoes={NIVEIS} />
          <Selecao rotulo="Urgência" value={f.urgencia} onChange={(e) => setF({ ...f, urgencia: Number(e.currentTarget.value) })} opcoes={NIVEIS} />
        </div>
        {/* prévia da prioridade: muda na hora quando impacto/urgência mudam */}
        <div className="flex items-center justify-between rounded-xl bg-superficie-2 px-3 py-2.5 text-sm">
          <span className="text-suave">Prioridade resultante</span>
          <AnimatePresence mode="wait" initial={false}>
            {prioridade && (
              <motion.span key={prioridade.id} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -8, opacity: 0 }} transition={MOLA_VIVA}>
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

export function PainelLateral({ chamado }: { chamado: ChamadoDetalhe }) {
  const { usuario, ehOperador } = useUsuario();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const [classificando, setClassificando] = useState(false);
  const encerrado = chamado.status.situacao === "F" || chamado.status.situacao === "C";
  const meu = chamado.operador?.id === usuario?.id;

  const assumir = useMutation({
    mutationFn: () => api(`/chamados/${chamado.id}/assumir`, { metodo: "POST" }),
    onSuccess: async () => {
      await atualizar();
      avisar({ tipo: "sucesso", mensagem: "Chamado assumido. Agora ele está com você." });
    },
    onError: (e) => avisar({ tipo: "erro", titulo: "Não foi possível assumir", mensagem: e.message }),
  });

  return (
    <div className="flex flex-col gap-4">
      <Secao titulo="Atendimento">
        <Linha rotulo="Status">
          <SeloStatus status={chamado.status} />
        </Linha>
        <Linha rotulo="Prioridade">
          <SeloPrioridade prioridade={chamado.prioridade} />
          <span className="ml-2 text-xs text-suave">
            I{chamado.impacto} × U{chamado.urgencia}
          </span>
        </Linha>
        <Linha rotulo="Grupo">{chamado.grupo?.nome}</Linha>
        <Linha rotulo="Operador">
          {chamado.operador ? (
            <span className={meu ? "font-medium text-marca-600 dark:text-marca-300" : ""}>
              {chamado.operador.nome}
              {meu && " (você)"}
            </span>
          ) : (
            <span className="text-amber-600 dark:text-amber-400">Na fila</span>
          )}
        </Linha>
        {ehOperador && !encerrado && !meu && (
          <Botao
            className="mt-2 w-full"
            tamanho="sm"
            variante="secundario"
            icone={<IconHandGrab size={15} />}
            carregando={assumir.isPending}
            onClick={() => assumir.mutate()}
          >
            Assumir chamado
          </Botao>
        )}
        {chamado.terceiro && <Linha rotulo="Terceiro">{chamado.terceiro.nome}</Linha>}
        {chamado.causa && <Linha rotulo="Causa">{chamado.causa.nome}</Linha>}
      </Secao>

      <Secao titulo="Solicitante">
        <Linha rotulo="Nome">{chamado.solicitante.nome}</Linha>
        <Linha rotulo="Unidade">{chamado.unidade && `${chamado.unidade.codigo} · ${chamado.unidade.nome}`}</Linha>
        <Linha rotulo="Canal">{chamado.canal.nome}</Linha>
        {chamado.aberto_por.id !== chamado.solicitante.id && <Linha rotulo="Aberto por">{chamado.aberto_por.nome}</Linha>}
      </Secao>

      <Secao
        titulo="Classificação"
        acao={
          ehOperador && (
            <BotaoIcone rotulo="Classificar chamado" onClick={() => setClassificando(true)} className="-mr-1.5 size-7">
              <IconPencil size={15} />
            </BotaoIcone>
          )
        }
      >
        <Linha rotulo="Ocorrência">{chamado.tipo_ocorrencia?.nome}</Linha>
        <Linha rotulo="Categoria">{chamado.categoria?.nome}</Linha>
        <Linha rotulo="Sub-categoria">{chamado.sub_categoria?.nome}</Linha>
        <Linha rotulo="Tipo">{chamado.tipo?.nome}</Linha>
      </Secao>

      <Secao titulo="Datas">
        <Linha rotulo="Aberto em">{formatarDataHora(chamado.criado_em)}</Linha>
        <Linha rotulo="Alterado em">{formatarDataHora(chamado.atualizado_em)}</Linha>
        <Linha rotulo="1º atendimento">{chamado.primeiro_atendimento_em && formatarDataHora(chamado.primeiro_atendimento_em)}</Linha>
        {chamado.resolvido_em && (
          <Linha rotulo="Resolvido em">
            {formatarDataHora(chamado.resolvido_em)}
            {chamado.resolvido_primeiro_contato && <span className="ml-1.5 text-xs text-emerald-600 dark:text-emerald-400">no 1º contato</span>}
          </Linha>
        )}
        {chamado.cancelado_em && <Linha rotulo="Cancelado em">{formatarDataHora(chamado.cancelado_em)}</Linha>}
        {chamado.agendamento_inicio && (
          <Linha rotulo="Agendado">
            {formatarDataHora(chamado.agendamento_inicio)}
            {chamado.agendamento_fim && <> até {formatarDataHora(chamado.agendamento_fim)}</>}
          </Linha>
        )}
        <Linha rotulo="SLA">
          <span className="text-xs text-suave">calculado a partir da parte 10</span>
        </Linha>
      </Secao>

      {ehOperador && <ModalClassificacao chamado={chamado} aberto={classificando} aoFechar={() => setClassificando(false)} />}
    </div>
  );
}
