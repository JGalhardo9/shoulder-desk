import { IconAdjustmentsHorizontal, IconChevronDown, IconLock, IconSend, IconWorld } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent, type KeyboardEvent } from "react";

import { api, enviarArquivo } from "@/api/client";
import { useCadastroAtivo, useFrases, useOperadores, useStatus } from "@/api/opcoes";
import type { Anexo, ChamadoDetalhe, Interacao } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { SeletorArquivos, useSoltarArquivos, validarArquivos } from "@/pages/chamados/Arquivos";
import { useAtualizarChamado } from "@/pages/chamados/comum";
import { Avatar } from "@/layout/MenuUsuario";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { localParaIso } from "@/ui/formato";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA } from "@/ui/movimento";
import { AreaTexto, Entrada, Selecao } from "@/ui/Selecao";

const ENCERRADO = ["F", "C"];

interface Formulario {
  texto: string;
  publica: boolean;
  statusId: string;
  causaId: string;
  grupoId: string;
  operadorId: string;
  formaId: string;
  minutos: string;
  terceiroId: string;
  protocolo: string;
  agendaInicio: string;
  agendaFim: string;
  fraseId: string;
}

const VAZIO: Formulario = {
  texto: "",
  publica: true,
  statusId: "",
  causaId: "",
  grupoId: "",
  operadorId: "",
  formaId: "",
  minutos: "",
  terceiroId: "",
  protocolo: "",
  agendaInicio: "",
  agendaFim: "",
  fraseId: "",
};

const num = (v: string) => (v ? Number(v) : undefined);

/** Resposta / mudança de status / transferência / finalização. */
export function NovaInteracao({ chamado }: { chamado: ChamadoDetalhe }) {
  const { usuario, ehOperador } = useUsuario();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const [f, setF] = useState<Formulario>(VAZIO);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [avancado, setAvancado] = useState(false);
  const definir = (campos: Partial<Formulario>) => setF((atual) => ({ ...atual, ...campos }));

  const status = useStatus();
  const causas = useCadastroAtivo("causas", ehOperador);
  const grupos = useCadastroAtivo("grupos", ehOperador);
  const formas = useCadastroAtivo("formas-atendimento", ehOperador && avancado);
  const terceiros = useCadastroAtivo("terceiros", ehOperador && avancado);
  const operadores = useOperadores(ehOperador);
  const frases = useFrases(chamado.auto_categoria_id);

  const encerrado = ENCERRADO.includes(chamado.status.situacao);
  const statusEscolhido = status.data?.find((s) => String(s.id) === f.statusId);
  const finalizando = statusEscolhido?.situacao === "F";
  const operadoresDoGrupo = (operadores.data ?? []).filter(
    (o) => !f.grupoId || o.grupos_ids.includes(Number(f.grupoId)),
  );

  const soltar = useSoltarArquivos((lista) => setArquivos((a) => [...a, ...validarArquivos(lista, avisar)]));

  const enviar = useMutation({
    mutationFn: async () => {
      const corpo = ehOperador
        ? {
            texto: f.texto.trim() || undefined,
            publica: f.publica,
            status_id: num(f.statusId),
            causa_id: finalizando ? num(f.causaId) : undefined,
            transferir_grupo_id: num(f.grupoId),
            transferir_operador_id: num(f.operadorId),
            forma_atendimento_id: num(f.formaId),
            minutos_gastos: num(f.minutos),
            terceiro_id: num(f.terceiroId),
            protocolo_terceiro: f.protocolo.trim() || undefined,
            agendamento_inicio: localParaIso(f.agendaInicio) ?? undefined,
            agendamento_fim: localParaIso(f.agendaFim) ?? undefined,
            frase_pronta_id: num(f.fraseId),
          }
        : { texto: f.texto.trim() };

      const temAlgo = Object.entries(corpo).some(([k, v]) => k !== "publica" && v !== undefined && v !== "");
      let interacaoId: number | undefined;
      if (temAlgo) {
        const inter = await api<Interacao>(`/chamados/${chamado.id}/interacoes`, { metodo: "POST", corpo });
        interacaoId = inter.id;
      }
      // anexos vão ligados à interação (ou ao chamado, se só há arquivos)
      for (const arquivo of arquivos) {
        await enviarArquivo<Anexo>(`/chamados/${chamado.id}/anexos`, arquivo, interacaoId ? { interacao_id: String(interacaoId) } : {});
      }
    },
    onSuccess: async () => {
      const mudouStatus = statusEscolhido ? ` Status: ${statusEscolhido.nome}.` : "";
      setF(VAZIO);
      setArquivos([]);
      setAvancado(false);
      await atualizar();
      avisar({ tipo: "sucesso", mensagem: `Registrado no chamado.${mudouStatus}` });
    },
    onError: (e) => {
      atualizar(); // a interação pode ter sido salva e só um anexo falhado
      avisar({ tipo: "erro", titulo: "Não foi possível registrar", mensagem: e.message });
    },
  });

  const algoParaEnviar =
    f.texto.trim() || arquivos.length > 0 ||
    (ehOperador && (f.statusId || f.grupoId || f.operadorId || f.minutos || f.terceiroId || f.agendaInicio || f.fraseId));

  function aoEnviar(e?: FormEvent) {
    e?.preventDefault();
    if (finalizando && !f.causaId) {
      avisar({ tipo: "erro", mensagem: "Informe a causa para finalizar o chamado." });
      return;
    }
    if (algoParaEnviar && !enviar.isPending) enviar.mutate();
  }

  function atalho(e: KeyboardEvent) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) aoEnviar();
  }

  if (!ehOperador && encerrado) {
    return (
      <p className="rounded-2xl border border-dashed border-borda-forte p-4 text-center text-sm text-suave">
        Este chamado foi encerrado. Se o problema continuar, abra um novo chamado.
      </p>
    );
  }

  const nota = ehOperador && !f.publica;

  return (
    <form
      onSubmit={aoEnviar}
      onKeyDown={atalho}
      {...soltar.props}
      className={cn(
        "relative rounded-2xl border bg-superficie shadow-sm transition-[border-color,box-shadow,background-color] duration-300",
        nota ? "border-amber-500/40 bg-amber-500/[0.03]" : "border-borda",
        soltar.sobre && "border-marca-500 shadow-[0_0_0_4px_rgb(109_93_252/0.15)]",
      )}
    >
      <AnimatePresence>
        {soltar.sobre && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-marca-500/10 text-sm font-medium text-marca-600 backdrop-blur-[2px] dark:text-marca-300"
          >
            Solte para anexar
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex items-start gap-3 p-4 pb-2">
        {usuario && <Avatar nome={usuario.nome} className="mt-1" />}
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {ehOperador && (
            <div className="flex flex-wrap items-center gap-2">
              {/* resposta pública × nota interna: a pílula desliza, o formulário muda de tom */}
              <div role="radiogroup" aria-label="Visibilidade" className="inline-flex rounded-lg bg-superficie-2 p-0.5 text-xs">
                {[
                  { v: true, rotulo: "Resposta", Icone: IconWorld },
                  { v: false, rotulo: "Nota interna", Icone: IconLock },
                ].map(({ v, rotulo, Icone }) => (
                  <button
                    key={rotulo}
                    type="button"
                    role="radio"
                    aria-checked={f.publica === v}
                    onClick={() => definir({ publica: v })}
                    className={cn("relative flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors", f.publica === v ? "text-texto" : "text-suave hover:text-texto")}
                  >
                    {f.publica === v && (
                      <motion.span layoutId="visibilidade" transition={MOLA} className="absolute inset-0 rounded-md bg-superficie shadow-sm ring-1 ring-borda" />
                    )}
                    <Icone size={13} className="relative" />
                    <span className="relative">{rotulo}</span>
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-suave">
                {nota ? "Só operadores veem esta nota." : "O solicitante recebe esta resposta."}
              </span>
            </div>
          )}

          <AreaTexto
            aria-label="Mensagem"
            placeholder={ehOperador ? "Escreva a resposta ou registre o que foi feito…" : "Escreva sua mensagem…"}
            value={f.texto}
            onChange={(e) => definir({ texto: e.currentTarget.value })}
            className="[&_textarea]:min-h-28"
          />

          {ehOperador && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Selecao
                rotulo="Status"
                vazio={`Manter: ${chamado.status.nome}`}
                value={f.statusId}
                onChange={(e) => definir({ statusId: e.currentTarget.value, causaId: "" })}
                opcoes={(status.data ?? [])
                  .filter((s) => s.id !== chamado.status.id && (!encerrado || !ENCERRADO.includes(s.situacao)))
                  .map((s) => ({ valor: s.id, rotulo: s.nome }))}
              />
              <AnimatePresence initial={false} mode="popLayout">
                {finalizando ? (
                  <motion.div key="causa" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
                    <Selecao
                      rotulo="Causa"
                      required
                      vazio="Escolha a causa"
                      value={f.causaId}
                      onChange={(e) => definir({ causaId: e.currentTarget.value })}
                      opcoes={(causas.data ?? []).map((c) => ({ valor: c.id, rotulo: c.nome }))}
                    />
                  </motion.div>
                ) : (
                  <motion.div key="frase" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
                    <Selecao
                      rotulo="Frase pronta"
                      vazio="Nenhuma"
                      value={f.fraseId}
                      onChange={(e) => {
                        const frase = frases.data?.find((x) => String(x.id) === e.currentTarget.value);
                        definir({
                          fraseId: e.currentTarget.value,
                          texto: frase ? (f.texto.trim() ? `${f.texto.trim()}\n\n${frase.texto}` : frase.texto) : f.texto,
                        });
                      }}
                      opcoes={(frases.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
          {ehOperador && encerrado && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Chamado encerrado: para registrar algo, escolha um status aberto (isso reabre o chamado).
            </p>
          )}

          {/* Ação avançada: revelada pela altura (masking), não empurra a tela de repente */}
          {ehOperador && (
            <div>
              <button
                type="button"
                aria-expanded={avancado}
                onClick={() => setAvancado((a) => !a)}
                className="flex items-center gap-1.5 text-xs font-medium text-suave transition-colors hover:text-texto"
              >
                <IconAdjustmentsHorizontal size={15} />
                Transferir, tempo, terceiros e agenda
                <motion.span animate={{ rotate: avancado ? 180 : 0 }} transition={MOLA}>
                  <IconChevronDown size={14} />
                </motion.span>
              </button>
              <AnimatePresence initial={false}>
                {avancado && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1, transition: { duration: DURACAO.base, ease: EASE_SAIDA } }}
                    exit={{ height: 0, opacity: 0, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
                    className="overflow-hidden"
                  >
                    <div className="grid gap-3 pt-3 sm:grid-cols-2">
                      <Selecao
                        rotulo="Transferir para o grupo"
                        vazio="Não transferir"
                        value={f.grupoId}
                        onChange={(e) => definir({ grupoId: e.currentTarget.value, operadorId: "" })}
                        opcoes={(grupos.data ?? []).map((g) => ({ valor: g.id, rotulo: g.nome }))}
                      />
                      <Selecao
                        rotulo="Transferir para o operador"
                        vazio={f.grupoId ? "Fila do grupo" : "Não transferir"}
                        value={f.operadorId}
                        onChange={(e) => definir({ operadorId: e.currentTarget.value })}
                        opcoes={operadoresDoGrupo.map((o) => ({ valor: o.id, rotulo: o.nome }))}
                      />
                      <Selecao
                        rotulo="Forma de atendimento"
                        vazio="—"
                        value={f.formaId}
                        onChange={(e) => definir({ formaId: e.currentTarget.value })}
                        opcoes={(formas.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))}
                      />
                      <Entrada
                        rotulo="Tempo gasto (minutos)"
                        type="number"
                        min={0}
                        max={1440}
                        value={f.minutos}
                        onChange={(e) => definir({ minutos: e.currentTarget.value })}
                      />
                      <Selecao
                        rotulo="Terceiro"
                        vazio="—"
                        value={f.terceiroId}
                        onChange={(e) => definir({ terceiroId: e.currentTarget.value })}
                        opcoes={(terceiros.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))}
                      />
                      <Entrada
                        rotulo="Protocolo do terceiro"
                        maxLength={100}
                        value={f.protocolo}
                        onChange={(e) => definir({ protocolo: e.currentTarget.value })}
                      />
                      <Entrada
                        rotulo="Agendamento: início"
                        type="datetime-local"
                        value={f.agendaInicio}
                        onChange={(e) => definir({ agendaInicio: e.currentTarget.value })}
                      />
                      <Entrada
                        rotulo="Agendamento: fim"
                        type="datetime-local"
                        min={f.agendaInicio || undefined}
                        value={f.agendaFim}
                        onChange={(e) => definir({ agendaFim: e.currentTarget.value })}
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borda px-4 py-2.5">
        <SeletorArquivos arquivos={arquivos} aoMudar={setArquivos} desabilitado={enviar.isPending} />
        <div className="flex items-center gap-3">
          <span className="hidden text-[11px] text-suave sm:inline">Ctrl + Enter envia</span>
          <Botao type="submit" tamanho="sm" carregando={enviar.isPending} disabled={!algoParaEnviar} icone={<IconSend size={14} />}>
            {finalizando ? "Finalizar" : nota ? "Salvar nota" : "Enviar"}
          </Botao>
        </div>
      </div>
    </form>
  );
}
