import {
  IconArrowsExchange,
  IconChevronDown,
  IconLock,
  IconSend,
  IconWorld,
} from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  useEffect,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { api, enviarArquivo } from "@/api/client";
import {
  useCadastroAtivo,
  useFrases,
  useOperadores,
  useStatus,
} from "@/api/opcoes";
import type { Anexo, ChamadoDetalhe, Interacao } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { BlocoAprovadores } from "@/pages/chamados/Aprovacao";
import { EscolherFrase } from "@/pages/chamados/EscolherFrase";
import { EscolherStatus } from "@/pages/chamados/EscolherStatus";
import {
  BotaoAnexar,
  ListaArquivos,
  useSoltarArquivos,
  validarArquivos,
} from "@/pages/chamados/Arquivos";
import { useAtualizarChamado } from "@/pages/chamados/comum";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA } from "@/ui/movimento";
import { Modal } from "@/ui/Modal";
import { AreaTexto, Entrada, Selecao } from "@/ui/Selecao";

const ENCERRADO = ["F", "C"];

interface Formulario {
  texto: string;
  publica: boolean;
  statusId: string;
  causaId: string;
  grupoId: string;
  operadorId: string;
  fraseId: string;
}

const VAZIO: Formulario = {
  texto: "",
  publica: true,
  statusId: "",
  causaId: "",
  grupoId: "",
  operadorId: "",
  fraseId: "",
};

const num = (v: string) => (v ? Number(v) : undefined);

/** Faixa que abre/fecha com a altura (masking): opções extras sem empurrar a tela de repente. */
function Revelar({
  aberto,
  children,
}: {
  aberto: boolean;
  children: ReactNode;
}) {
  return (
    <AnimatePresence initial={false}>
      {aberto && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{
            height: "auto",
            opacity: 1,
            transition: { duration: DURACAO.base, ease: EASE_SAIDA },
          }}
          exit={{
            height: 0,
            opacity: 0,
            transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
          }}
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
 * "Transferir chamado" abre status + grupo + operador juntos.
 */
export function NovaInteracao({ chamado }: { chamado: ChamadoDetalhe }) {
  const { ehOperador } = useUsuario();
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);
  const [f, setF] = useState<Formulario>(VAZIO);
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [transferir, setTransferir] = useState(false);
  const [criandoFrase, setCriandoFrase] = useState(false);
  const [aprovadores, setAprovadores] = useState<number[]>([]);
  const [sequencial, setSequencial] = useState(false);
  const [tentouSemAprovador, setTentouSemAprovador] = useState(false);
  const definir = (campos: Partial<Formulario>) =>
    setF((atual) => ({ ...atual, ...campos }));

  const status = useStatus();
  const causas = useCadastroAtivo("causas", ehOperador);
  const grupos = useCadastroAtivo("grupos", ehOperador && transferir);
  const operadores = useOperadores(ehOperador && transferir);
  const frases = useFrases(chamado.auto_categoria_id);

  const encerrado = ENCERRADO.includes(chamado.status.situacao);
  // transferir muda o status para "Transferência" sozinho
  const transferindo = Boolean(f.grupoId || f.operadorId);
  const statusTransferencia = (status.data ?? []).find((s) =>
    /transfer/i.test(s.nome),
  );
  const statusEscolhido =
    transferindo && statusTransferencia
      ? statusTransferencia
      : status.data?.find((s) => String(s.id) === f.statusId);
  const finalizando = statusEscolhido?.situacao === "F";
  // "Aguardando Aprovação": precisa dizer quem aprova (se ainda não há pedido em andamento)
  const pedindoAprovacao =
    ehOperador &&
    statusEscolhido?.nome === "Aguardando Aprovação" &&
    !chamado.aprovacoes.some((a) => a.decisao === null);
  const faltaAprovador = pedindoAprovacao && aprovadores.length === 0;
  const nota = ehOperador && !f.publica;
  const operadoresDoGrupo = (operadores.data ?? []).filter(
    (o) => !f.grupoId || o.grupos_ids.includes(Number(f.grupoId)),
  );

  // "Transferência" não entra: transferir é pelo botão Transferir.
  // O status atual entra (responder sem mudar de status), menos em chamado encerrado.
  const opcoesStatus = (status.data ?? []).filter((s) =>
    s.id === chamado.status.id
      ? !encerrado
      : !/transfer/i.test(s.nome) &&
        (!encerrado || !ENCERRADO.includes(s.situacao)),
  );
  // resposta ao solicitante sempre diz em que pé o chamado fica
  const statusObrigatorio = ehOperador && f.publica && !transferindo;
  const faltaStatus =
    statusObrigatorio && Boolean(f.texto.trim()) && !f.statusId;

  function escolherGrupo(grupoId: string) {
    definir({ grupoId, operadorId: "" });
  }

  function alternarTransferir() {
    if (transferir) definir({ grupoId: "", operadorId: "" }); // fechar = desistir da transferência
    setTransferir((t) => !t);
  }

  const soltar = useSoltarArquivos((lista) =>
    setArquivos((a) => [...a, ...validarArquivos(lista, avisar)]),
  );

  const enviar = useMutation({
    mutationFn: async () => {
      const corpo = ehOperador
        ? {
            texto: f.texto.trim() || undefined,
            publica: f.publica,
            status_id: statusEscolhido?.id,
            causa_id: finalizando ? num(f.causaId) : undefined,
            transferir_grupo_id: num(f.grupoId),
            transferir_operador_id: num(f.operadorId),
            frase_pronta_id: num(f.fraseId),
            aprovadores_ids: pedindoAprovacao ? aprovadores : undefined,
            aprovacao_sequencial: pedindoAprovacao ? sequencial : undefined,
          }
        : { texto: f.texto.trim() };

      const temAlgo = Object.entries(corpo).some(
        ([k, v]) => k !== "publica" && v !== undefined && v !== "",
      );
      let interacaoId: number | undefined;
      if (temAlgo) {
        interacaoId = (
          await api<Interacao>(`/chamados/${chamado.id}/interacoes`, {
            metodo: "POST",
            corpo,
          })
        ).id;
      }
      for (const arquivo of arquivos) {
        await enviarArquivo<Anexo>(
          `/chamados/${chamado.id}/anexos`,
          arquivo,
          interacaoId ? { interacao_id: String(interacaoId) } : {},
        );
      }
    },
    onSuccess: async () => {
      const mudou =
        statusEscolhido && statusEscolhido.id !== chamado.status.id
          ? ` Status: ${statusEscolhido.nome}.`
          : "";
      setF(VAZIO);
      setArquivos([]);
      setAprovadores([]);
      setSequencial(false);
      setTentouSemAprovador(false);
      setTransferir(false);
      await atualizar();
      avisar({ tipo: "sucesso", mensagem: `Registrado no chamado.${mudou}` });
    },
    onError: (e) => {
      atualizar(); // a interação pode ter sido salva e só um anexo falhado
      avisar({
        tipo: "erro",
        titulo: "Não foi possível registrar",
        mensagem: e.message,
      });
    },
  });

  const algoParaEnviar = Boolean(
    f.texto.trim() ||
    arquivos.length > 0 ||
    (ehOperador && (f.statusId || f.grupoId || f.operadorId)),
  );

  function aoEnviar(e?: FormEvent) {
    e?.preventDefault();
    if (faltaStatus) {
      avisar({
        tipo: "erro",
        mensagem: "Escolha o status para responder o chamado.",
      });
      return;
    }
    if (faltaAprovador) {
      setTentouSemAprovador(true);
      avisar({
        tipo: "erro",
        mensagem: "Escolha quem deve aprovar antes de enviar.",
      });
      return;
    }
    if (finalizando && !f.causaId) {
      avisar({
        tipo: "erro",
        mensagem: "Escolha a causa para finalizar o chamado.",
      });
      return;
    }
    if (algoParaEnviar && !enviar.isPending) enviar.mutate();
  }

  if (!ehOperador && encerrado) {
    return (
      <p className="rounded-2xl border border-dashed border-borda-forte p-4 text-center text-sm text-suave">
        Este chamado foi encerrado. Se o problema continuar, abra um novo
        chamado.
      </p>
    );
  }

  const textoBotao = finalizando
    ? "Finalizar"
    : f.grupoId || f.operadorId
      ? "Transferir"
      : nota
        ? "Salvar comentário"
        : f.texto.trim() || arquivos.length
          ? "Enviar"
          : "Salvar";

  return (
    <>
      <form
        onSubmit={aoEnviar}
        onKeyDown={(e: KeyboardEvent) =>
          e.key === "Enter" && (e.ctrlKey || e.metaKey) && aoEnviar()
        }
        {...soltar.props}
        className={cn(
          "relative rounded-2xl border bg-superficie shadow-sm transition-[border-color,box-shadow] duration-300",
          "focus-within:shadow-[0_0_0_4px_rgb(109_93_252/0.12)]",
          nota
            ? "border-amber-500/50"
            : "border-borda focus-within:border-marca-500/60",
          soltar.sobre && "border-marca-500",
        )}
      >
        {soltar.sobre && (
          <div className="pointer-events-none absolute inset-0 z-10 flex rounded-2xl items-center justify-center bg-marca-500/10 text-sm font-medium text-marca-600 backdrop-blur-[2px] dark:text-marca-300">
            Solte para anexar
          </div>
        )}

        {/* aviso de comentário interno: aparece só quando é comentário interno */}
        <Revelar aberto={nota}>
          <p className="flex items-center gap-1.5 rounded-t-2xl bg-amber-500/10 px-4 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">
            <IconLock size={13} /> Comentário interno: o solicitante não vê.
          </p>
        </Revelar>

        <label className="sr-only" htmlFor="resposta">
          Mensagem
        </label>
        <textarea
          id="resposta"
          value={f.texto}
          onChange={(e) => definir({ texto: e.currentTarget.value })}
          placeholder={
            ehOperador
              ? nota
                ? "Comentário para a equipe…"
                : "Escreva sua resposta ao solicitante…"
              : "Escreva sua mensagem…"
          }
          className="block max-h-96 min-h-24 w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-sm leading-relaxed outline-none [field-sizing:content] placeholder:text-suave/70"
        />

        {arquivos.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pb-2">
            <ListaArquivos arquivos={arquivos} aoMudar={setArquivos} />
          </div>
        )}

        {/* ferramentas do texto: logo abaixo da mensagem */}
        <div className="flex flex-wrap items-center gap-1 px-2.5 pb-2">
          <BotaoAnexar
            aoEscolher={(novos) => setArquivos((a) => [...a, ...novos])}
            desabilitado={enviar.isPending}
          />
          {ehOperador && (
            <EscolherFrase
              frases={frases.data ?? []}
              carregando={frases.isPending}
              aoCriar={() => setCriandoFrase(true)}
              aoEscolher={(frase) =>
                definir({
                  fraseId: String(frase.id),
                  texto: f.texto.trim()
                    ? `${f.texto.trim()}\n\n${frase.texto}`
                    : frase.texto,
                })
              }
            />
          )}
          {ehOperador && (
            <>
              <span aria-hidden className="mx-1 h-5 w-px bg-borda" />
              <BotaoOpcao
                aberto={transferir}
                aoClicar={alternarTransferir}
                icone={<IconArrowsExchange size={15} />}
                destaque
              >
                Transferir
              </BotaoOpcao>
            </>
          )}
        </div>

        {/* transferir: só aparece quando o operador pede */}
        {ehOperador && (
          <Revelar aberto={transferir}>
            <div className="mx-3 mb-3 rounded-xl border border-marca-500/25 bg-marca-500/[0.04] p-3">
              <p className="mb-2.5 flex flex-wrap items-center gap-x-1.5 text-xs">
                <span className="font-medium text-marca-600 dark:text-marca-300">
                  Transferir para
                </span>
                <span className="text-suave">
                  · hoje com {chamado.operador?.nome ?? "ninguém"}
                  {chamado.grupo ? ` (${chamado.grupo.nome})` : ""}
                  {statusTransferencia &&
                    ` · o status muda para ${statusTransferencia.nome}`}
                </span>
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Selecao
                  rotulo="Grupo"
                  vazio="Manter o grupo"
                  value={f.grupoId}
                  onChange={(e) => escolherGrupo(e.currentTarget.value)}
                  opcoes={(grupos.data ?? []).map((g) => ({
                    valor: g.id,
                    rotulo: g.nome,
                  }))}
                />
                <Selecao
                  rotulo="Operador"
                  vazio={
                    f.grupoId ? "Fila do grupo (ninguém)" : "Manter o operador"
                  }
                  value={f.operadorId}
                  onChange={(e) =>
                    definir({ operadorId: e.currentTarget.value })
                  }
                  opcoes={operadoresDoGrupo.map((o) => ({
                    valor: o.id,
                    rotulo: o.nome,
                  }))}
                />
              </div>
            </div>
          </Revelar>
        )}

        {/* finalizar exige a causa: o campo aparece junto, no momento certo */}
        {ehOperador && (
          <Revelar aberto={finalizando}>
            <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                Para finalizar, informe a causa:
              </span>
              <Selecao
                compacto
                aria-label="Causa"
                required
                vazio="Escolha a causa"
                value={f.causaId}
                onChange={(e) => definir({ causaId: e.currentTarget.value })}
                opcoes={(causas.data ?? []).map((c) => ({
                  valor: c.id,
                  rotulo: c.nome,
                }))}
              />
            </div>
          </Revelar>
        )}

        {/* Aguardando Aprovação: escolher quem aprova é obrigatório */}
        {ehOperador && (
          <Revelar aberto={pedindoAprovacao}>
            <div className="mx-3 mb-3">
              <BlocoAprovadores
                escolhidos={aprovadores}
                aoMudar={(ids) => {
                  setAprovadores(ids);
                  if (ids.length) setTentouSemAprovador(false);
                }}
                sequencial={sequencial}
                aoMudarSequencial={setSequencial}
                faltando={tentouSemAprovador && faltaAprovador}
              />
            </div>
          </Revelar>
        )}

        {ehOperador && encerrado && !f.statusId && (
          <p className="px-4 pb-3 text-xs text-amber-600 dark:text-amber-400">
            Chamado encerrado. Para registrar algo, escolha um status aberto (o
            chamado é reaberto).
          </p>
        )}

        {/* rodapé: quem vê à esquerda; status e enviar à direita */}
        <div className="flex flex-wrap items-center gap-2 rounded-b-2xl border-t border-borda bg-superficie-2/30 px-2.5 py-2">
          {ehOperador && (
            <div
              role="radiogroup"
              aria-label="Quem vê"
              className="inline-flex rounded-lg bg-superficie-2 p-0.5 text-xs"
            >
              {[
                { v: true, rotulo: "Resposta", Icone: IconWorld },
                { v: false, rotulo: "Comentário interno", Icone: IconLock },
              ].map(({ v, rotulo, Icone }) => (
                <button
                  key={rotulo}
                  type="button"
                  role="radio"
                  aria-checked={f.publica === v}
                  onClick={() => definir({ publica: v })}
                  className={cn(
                    "relative flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium transition-colors",
                    f.publica === v
                      ? "text-texto"
                      : "text-suave hover:text-texto",
                  )}
                >
                  {f.publica === v && (
                    <motion.span
                      layoutId="visibilidade"
                      transition={MOLA}
                      className="absolute inset-0 rounded-md bg-superficie shadow-sm ring-1 ring-borda"
                    />
                  )}
                  <Icone size={13} className="relative" />
                  <span className="relative">{rotulo}</span>
                </button>
              ))}
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            {ehOperador && transferindo && statusTransferencia ? (
              <span
                title="Ao transferir, o status muda para Transferência"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-marca-500/12 px-2.5 text-xs font-medium text-marca-600 ring-1 ring-marca-500/25 ring-inset dark:text-marca-300"
              >
                <IconArrowsExchange size={14} />
                {statusTransferencia.nome}
              </span>
            ) : (
              ehOperador && (
                <EscolherStatus
                  atual={chamado.status}
                  opcoes={opcoesStatus}
                  valor={f.statusId}
                  obrigatorio={statusObrigatorio}
                  aoMudar={(id) => definir({ statusId: id, causaId: "" })}
                />
              )
            )}
            <Botao
              type="submit"
              tamanho="sm"
              carregando={enviar.isPending}
              disabled={!algoParaEnviar}
              icone={<IconSend size={14} />}
              title="Ctrl + Enter"
            >
              {textoBotao}
            </Botao>
          </div>
        </div>
      </form>

      {/* fora do <form>: teclas da janela não disparam o envio da resposta */}
      {ehOperador && (
        <NovaFrase
          aberto={criandoFrase}
          aoFechar={() => setCriandoFrase(false)}
          textoInicial={f.texto.trim()}
          autoCategoriaId={chamado.auto_categoria_id}
          assunto={chamado.assunto}
        />
      )}
    </>
  );
}

/** Criar uma frase pronta sem sair do chamado (já vem com o texto que está sendo escrito). */
function NovaFrase({
  aberto,
  aoFechar,
  textoInicial,
  autoCategoriaId,
  assunto,
}: {
  aberto: boolean;
  aoFechar: () => void;
  textoInicial: string;
  autoCategoriaId: number | null;
  assunto: string;
}) {
  const avisar = useAvisos();
  const queryClient = useQueryClient();
  const [nome, setNome] = useState("");
  const [texto, setTexto] = useState("");
  const [soAssunto, setSoAssunto] = useState(false);

  // ao abrir, começa com o texto da resposta
  useEffect(() => {
    if (aberto) {
      setNome("");
      setTexto(textoInicial);
      setSoAssunto(false);
    }
  }, [aberto, textoInicial]);

  const criar = useMutation({
    mutationFn: () =>
      api("/frases-prontas", {
        metodo: "POST",
        corpo: {
          nome: nome.trim(),
          texto: texto.trim(),
          auto_categoria_id: soAssunto ? autoCategoriaId : null,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["opcoes", "/frases-prontas"],
      });
      await queryClient.invalidateQueries({
        queryKey: ["cadastros", "frases-prontas"],
      });
      avisar({
        tipo: "sucesso",
        mensagem: `Frase “${nome.trim()}” criada. Ela já aparece em “Frase pronta”.`,
      });
      aoFechar();
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível criar a frase",
        mensagem: e.message,
      }),
  });

  const valido = nome.trim() && texto.trim();
  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Nova frase pronta"
      largura="lg"
      rodape={
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-xs text-suave">
            Só você vê e usa as suas frases.
          </span>
          <Botao type="button" variante="fantasma" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao
            type="button"
            carregando={criar.isPending}
            disabled={!valido}
            onClick={() => criar.mutate()}
          >
            Criar frase
          </Botao>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <Entrada
          rotulo="Título"
          required
          maxLength={150}
          value={nome}
          onChange={(e) => setNome(e.currentTarget.value)}
          placeholder="Ex.: Caixa reiniciado"
          data-autofocus
        />
        <AreaTexto
          rotulo="Texto"
          required
          rows={7}
          value={texto}
          onChange={(e) => setTexto(e.currentTarget.value)}
          placeholder="O texto que entra na resposta"
        />
        {autoCategoriaId && (
          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={soAssunto}
              onChange={(e) => setSoAssunto(e.currentTarget.checked)}
              className="mt-0.5 accent-marca-500"
            />
            <span>
              Mostrar só em chamados deste assunto
              <span className="block text-xs text-suave">{assunto}</span>
            </span>
          </label>
        )}
      </div>
    </Modal>
  );
}

/** Botão de texto que abre/fecha uma faixa de opções (ex.: Transferir). */
function BotaoOpcao({
  aberto,
  aoClicar,
  icone,
  destaque,
  title,
  children,
}: {
  aberto: boolean;
  aoClicar: () => void;
  icone: ReactNode;
  destaque?: boolean;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={aberto}
      onClick={aoClicar}
      title={title}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors",
        aberto
          ? destaque
            ? "bg-marca-500/12 text-marca-600 dark:text-marca-300"
            : "bg-superficie-2 text-texto"
          : "text-suave hover:bg-superficie-2 hover:text-texto",
      )}
    >
      {icone}
      {children}
      <IconChevronDown
        size={13}
        className={cn(
          "transition-transform duration-200",
          aberto && "rotate-180",
        )}
      />
    </button>
  );
}
