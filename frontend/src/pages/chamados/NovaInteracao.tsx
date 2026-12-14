import { IconDots, IconLock, IconSend, IconWorld } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";

import { api, enviarArquivo } from "@/api/client";
import { useCadastroAtivo, useFrases, useOperadores, useStatus } from "@/api/opcoes";
import type { Anexo, ChamadoDetalhe, Interacao } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { BotaoAnexar, ListaArquivos, useSoltarArquivos, validarArquivos } from "@/pages/chamados/Arquivos";
import { useAtualizarChamado } from "@/pages/chamados/comum";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { localParaIso } from "@/ui/formato";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA } from "@/ui/movimento";
import { Entrada, Selecao } from "@/ui/Selecao";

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

/** Faixa que abre/fecha com a altura (masking): opções extras sem empurrar a tela de repente. */
function Revelar({ aberto, children }: { aberto: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {aberto && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1, transition: { duration: DURACAO.base, ease: EASE_SAIDA } }}
          exit={{ height: 0, opacity: 0, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
          className="overflow-hidden"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Caixa de resposta: o texto em primeiro plano e as ações numa barra só.
 * Opções raras (transferir, tempo, terceiros, agenda) ficam em "Mais".
 */
export function NovaInteracao({ chamado }: { chamado: ChamadoDetalhe }) {
  const { ehOperador } = useUsuario();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const [f, setF] = useState<Formulario>(VAZIO);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [mais, setMais] = useState(false);
  const definir = (campos: Partial<Formulario>) => setF((atual) => ({ ...atual, ...campos }));

  const status = useStatus();
  const causas = useCadastroAtivo("causas", ehOperador);
  const grupos = useCadastroAtivo("grupos", ehOperador && mais);
  const formas = useCadastroAtivo("formas-atendimento", ehOperador && mais);
  const terceiros = useCadastroAtivo("terceiros", ehOperador && mais);
  const operadores = useOperadores(ehOperador && mais);
  const frases = useFrases(chamado.auto_categoria_id);

  const encerrado = ENCERRADO.includes(chamado.status.situacao);
  const statusEscolhido = status.data?.find((s) => String(s.id) === f.statusId);
  const finalizando = statusEscolhido?.situacao === "F";
  const nota = ehOperador && !f.publica;
  const operadoresDoGrupo = (operadores.data ?? []).filter((o) => !f.grupoId || o.grupos_ids.includes(Number(f.grupoId)));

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
        interacaoId = (await api<Interacao>(`/chamados/${chamado.id}/interacoes`, { metodo: "POST", corpo })).id;
      }
      for (const arquivo of arquivos) {
        await enviarArquivo<Anexo>(`/chamados/${chamado.id}/anexos`, arquivo, interacaoId ? { interacao_id: String(interacaoId) } : {});
      }
    },
    onSuccess: async () => {
      const mudou = statusEscolhido ? ` Status: ${statusEscolhido.nome}.` : "";
      setF(VAZIO);
      setArquivos([]);
      setMais(false);
      await atualizar();
      avisar({ tipo: "sucesso", mensagem: `Registrado no chamado.${mudou}` });
    },
    onError: (e) => {
      atualizar(); // a interação pode ter sido salva e só um anexo falhado
      avisar({ tipo: "erro", titulo: "Não foi possível registrar", mensagem: e.message });
    },
  });

  const algoParaEnviar = Boolean(
    f.texto.trim() || arquivos.length > 0 ||
      (ehOperador && (f.statusId || f.grupoId || f.operadorId || f.minutos || f.terceiroId || f.agendaInicio)),
  );

  function aoEnviar(e?: FormEvent) {
    e?.preventDefault();
    if (finalizando && !f.causaId) {
      avisar({ tipo: "erro", mensagem: "Escolha a causa para finalizar o chamado." });
      return;
    }
    if (algoParaEnviar && !enviar.isPending) enviar.mutate();
  }

  if (!ehOperador && encerrado) {
    return (
      <p className="rounded-2xl border border-dashed border-borda-forte p-4 text-center text-sm text-suave">
        Este chamado foi encerrado. Se o problema continuar, abra um novo chamado.
      </p>
    );
  }

  const textoBotao = finalizando ? "Finalizar" : nota ? "Salvar nota" : f.texto.trim() || arquivos.length ? "Enviar" : "Salvar";

  return (
    <form
      onSubmit={aoEnviar}
      onKeyDown={(e: KeyboardEvent) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && aoEnviar()}
      {...soltar.props}
      className={cn(
        "relative overflow-hidden rounded-2xl border bg-superficie shadow-sm transition-[border-color,box-shadow] duration-300",
        "focus-within:shadow-[0_0_0_4px_rgb(109_93_252/0.12)]",
        nota ? "border-amber-500/50" : "border-borda focus-within:border-marca-500/60",
        soltar.sobre && "border-marca-500",
      )}
    >
      {soltar.sobre && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-marca-500/10 text-sm font-medium text-marca-600 backdrop-blur-[2px] dark:text-marca-300">
          Solte para anexar
        </div>
      )}

      {/* aviso de nota interna: aparece só quando é nota */}
      <Revelar aberto={nota}>
        <p className="flex items-center gap-1.5 bg-amber-500/10 px-4 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">
          <IconLock size={13} /> Nota interna: o solicitante não vê.
        </p>
      </Revelar>

      <label className="sr-only" htmlFor="resposta">
        Mensagem
      </label>
      <textarea
        id="resposta"
        value={f.texto}
        onChange={(e) => definir({ texto: e.currentTarget.value })}
        placeholder={ehOperador ? (nota ? "Anotação para a equipe…" : "Escreva sua resposta ao solicitante…") : "Escreva sua mensagem…"}
        className="block max-h-96 min-h-24 w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-sm leading-relaxed outline-none [field-sizing:content] placeholder:text-suave/70"
      />

      {arquivos.length > 0 && (
        <div className="flex flex-wrap gap-2 px-4 pb-2">
          <ListaArquivos arquivos={arquivos} aoMudar={setArquivos} />
        </div>
      )}

      {/* finalizar exige a causa: o campo aparece junto, no momento certo */}
      {ehOperador && (
        <Revelar aberto={finalizando}>
          <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Para finalizar, informe a causa:</span>
            <Selecao
              compacto
              aria-label="Causa"
              required
              vazio="Escolha a causa"
              value={f.causaId}
              onChange={(e) => definir({ causaId: e.currentTarget.value })}
              opcoes={(causas.data ?? []).map((c) => ({ valor: c.id, rotulo: c.nome }))}
            />
          </div>
        </Revelar>
      )}

      {ehOperador && encerrado && !f.statusId && (
        <p className="px-4 pb-3 text-xs text-amber-600 dark:text-amber-400">
          Chamado encerrado. Para registrar algo, escolha um status aberto (o chamado é reaberto).
        </p>
      )}

      {/* opções raras */}
      {ehOperador && (
        <Revelar aberto={mais}>
          <div className="grid gap-3 border-t border-borda bg-superficie-2/40 px-4 py-4 sm:grid-cols-2">
            <Selecao rotulo="Transferir para o grupo" vazio="Não transferir" value={f.grupoId} onChange={(e) => definir({ grupoId: e.currentTarget.value, operadorId: "" })} opcoes={(grupos.data ?? []).map((g) => ({ valor: g.id, rotulo: g.nome }))} />
            <Selecao rotulo="Transferir para o operador" vazio={f.grupoId ? "Fila do grupo" : "Não transferir"} value={f.operadorId} onChange={(e) => definir({ operadorId: e.currentTarget.value })} opcoes={operadoresDoGrupo.map((o) => ({ valor: o.id, rotulo: o.nome }))} />
            <Selecao rotulo="Forma de atendimento" vazio="—" value={f.formaId} onChange={(e) => definir({ formaId: e.currentTarget.value })} opcoes={(formas.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
            <Entrada rotulo="Tempo gasto (minutos)" type="number" min={0} max={1440} value={f.minutos} onChange={(e) => definir({ minutos: e.currentTarget.value })} />
            <Selecao rotulo="Terceiro" vazio="—" value={f.terceiroId} onChange={(e) => definir({ terceiroId: e.currentTarget.value })} opcoes={(terceiros.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))} />
            <Entrada rotulo="Protocolo do terceiro" maxLength={100} value={f.protocolo} onChange={(e) => definir({ protocolo: e.currentTarget.value })} />
            <Entrada rotulo="Agendamento: início" type="datetime-local" value={f.agendaInicio} onChange={(e) => definir({ agendaInicio: e.currentTarget.value })} />
            <Entrada rotulo="Agendamento: fim" type="datetime-local" min={f.agendaInicio || undefined} value={f.agendaFim} onChange={(e) => definir({ agendaFim: e.currentTarget.value })} />
          </div>
        </Revelar>
      )}

      {/* barra de ferramentas: tudo numa linha */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-borda px-2.5 py-2">
        {ehOperador && (
          <div role="radiogroup" aria-label="Quem vê" className="inline-flex rounded-lg bg-superficie-2 p-0.5 text-xs">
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
                {f.publica === v && <motion.span layoutId="visibilidade" transition={MOLA} className="absolute inset-0 rounded-md bg-superficie shadow-sm ring-1 ring-borda" />}
                <Icone size={13} className="relative" />
                <span className="relative">{rotulo}</span>
              </button>
            ))}
          </div>
        )}
        <BotaoAnexar soIcone={ehOperador} aoEscolher={(novos) => setArquivos((a) => [...a, ...novos])} desabilitado={enviar.isPending} />
        {ehOperador && (frases.data?.length ?? 0) > 0 && (
          <Selecao
            compacto
            className="w-32"
            aria-label="Inserir frase pronta"
            vazio="Frase pronta"
            value=""
            onChange={(e) => {
              const frase = frases.data?.find((x) => String(x.id) === e.currentTarget.value);
              if (frase) definir({ fraseId: String(frase.id), texto: f.texto.trim() ? `${f.texto.trim()}\n\n${frase.texto}` : frase.texto });
            }}
            opcoes={(frases.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }))}
          />
        )}
        {ehOperador && (
          <button
            type="button"
            aria-expanded={mais}
            onClick={() => setMais((m) => !m)}
            title="Transferir, tempo gasto, terceiros e agenda"
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs transition-colors hover:bg-superficie-2 hover:text-texto", mais ? "bg-superficie-2 text-texto" : "text-suave")}
          >
            <IconDots size={15} /> Mais
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          {ehOperador && (
            <Selecao
              compacto
              className="w-36"
              aria-label="Status do chamado"
              vazio={`Status: ${chamado.status.nome}`}
              value={f.statusId}
              onChange={(e) => definir({ statusId: e.currentTarget.value, causaId: "" })}
              opcoes={(status.data ?? [])
                .filter((s) => s.id !== chamado.status.id && (!encerrado || !ENCERRADO.includes(s.situacao)))
                .map((s) => ({ valor: s.id, rotulo: `→ ${s.nome}` }))}
            />
          )}
          <Botao type="submit" tamanho="sm" carregando={enviar.isPending} disabled={!algoParaEnviar} icone={<IconSend size={14} />} title="Ctrl + Enter">
            {textoBotao}
          </Botao>
        </div>
      </div>
    </form>
  );
}
