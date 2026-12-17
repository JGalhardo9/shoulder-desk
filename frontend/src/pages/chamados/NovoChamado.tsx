/**
 * "Criar Chamado": janela sobre a lista, no mesmo jeito do Portal do Solicitante do Desk.
 *
 * Duas etapas na mesma janela:
 * 1. Assunto — guiado (Setor → Área → Assunto, ou "Não sei"); ver GuiaAssunto.
 * 2. Detalhes — avisos do assunto, descrição, anexos e (operador) urgência.
 * "Voltar" desfaz um passo por vez, em qualquer ponto.
 */
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconBulb,
  IconCheck,
} from "@tabler/icons-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  useId,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router";

import { api, enviarArquivo } from "@/api/client";
import { useCatalogo, useMatriz } from "@/api/opcoes";
import type { ChamadoDetalhe } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { ErroCarregar } from "@/components/Pagina";
import {
  SeletorArquivos,
  useSoltarArquivos,
  validarArquivos,
} from "@/pages/chamados/Arquivos";
import { Aviso, AvisoRepeticao } from "@/pages/chamados/AvisosAssunto";
import {
  chaveSetor,
  GuiaAssunto,
  INICIO,
  OUTRO,
  type Caminho,
  type Escolha,
} from "@/pages/chamados/GuiaAssunto";
import { SeloPrioridade } from "@/pages/chamados/visual";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA } from "@/ui/movimento";
import { Modal } from "@/ui/Modal";
import { AreaTexto, Selecao } from "@/ui/Selecao";

const NIVEIS = [
  { valor: 1, rotulo: "Baixa" },
  { valor: 2, rotulo: "Média" },
  { valor: 3, rotulo: "Alta" },
];

const num = (v: string) => (v ? Number(v) : undefined);

/** Cabeçalho de cada bloco da janela: número da etapa, título e uma linha de ajuda. */
function Bloco({
  numero,
  titulo,
  ajuda,
  feito,
  etiqueta,
  children,
}: {
  numero: number;
  titulo: string;
  ajuda?: string;
  feito?: boolean;
  etiqueta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3" aria-label={titulo}>
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
            feito
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              : "bg-marca-500 text-white",
          )}
        >
          {feito ? <IconCheck size={14} /> : numero}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{titulo}</h3>
          {ajuda && <p className="text-xs text-suave">{ajuda}</p>}
        </div>
        {etiqueta}
      </header>
      {children}
    </section>
  );
}

function Etiqueta({ obrigatorio }: { obrigatorio: boolean }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
        obrigatorio
          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
          : "bg-superficie-2 text-suave",
      )}
    >
      {obrigatorio ? "Obrigatório" : "Opcional"}
    </span>
  );
}

/* =====================================================================
   Janela
   ===================================================================== */

export function CriarChamado({
  aberto,
  aoFechar,
}: {
  aberto: boolean;
  aoFechar: () => void;
}) {
  const { ehOperador } = useUsuario();
  const avisar = useAvisos();
  const navegar = useNavigate();
  const queryClient = useQueryClient();
  const idForm = useId();

  const [escolha, setEscolha] = useState<Escolha>(null);
  const [caminho, setCaminho] = useState<Caminho>(INICIO);
  const [trocando, setTrocando] = useState(false);
  const [assuntoLivre, setAssuntoLivre] = useState("");
  const [descricao, setDescricao] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  // só operador
  const [urgencia, setUrgencia] = useState("");

  const catalogo = useCatalogo();
  const matriz = useMatriz();
  const itens = useMemo(() => catalogo.data ?? [], [catalogo.data]);
  const item =
    typeof escolha === "number"
      ? itens.find((i) => i.id === escolha)
      : undefined;
  const escolheu = escolha !== null;

  const urg = Number(urgencia) || item?.urgencia || 1;
  const prioridade = matriz.data?.find(
    (m) => m.impacto === (item?.impacto || 1) && m.urgencia === urg,
  )?.prioridade;

  const soltar = useSoltarArquivos((lista) =>
    setArquivos((a) => [...a, ...validarArquivos(lista, avisar)]),
  );

  function limpar() {
    setEscolha(null);
    setCaminho(INICIO);
    setTrocando(false);
    setAssuntoLivre("");
    setDescricao("");
    setArquivos([]);
    setUrgencia("");
  }

  function fechar() {
    limpar();
    aoFechar();
  }

  function escolher(e: Escolha) {
    setEscolha(e);
  }

  // o que ainda falta (mostrado ao lado do botão Criar)
  const faltando: string[] = [];
  if (!escolheu) faltando.push("o assunto");
  if (escolha === OUTRO && !assuntoLivre.trim())
    faltando.push("o assunto (texto)");
  if (!descricao.trim()) faltando.push("a descrição");
  if (item?.exige_anexo && arquivos.length === 0) faltando.push("um anexo");
  const pronto = faltando.length === 0;

  const criar = useMutation({
    mutationFn: async () => {
      const corpo = {
        auto_categoria_id: item?.id,
        assunto: escolha === OUTRO ? assuntoLivre.trim() : undefined,
        descricao: descricao.trim(),
        // assunto livre: vai para a área escolhida no caminho
        ...(escolha === OUTRO &&
          caminho.area !== null &&
          caminho.area > 0 && { grupo_id: caminho.area }),
        ...(ehOperador && { urgencia: num(urgencia) }),
      };
      const chamado = await api<ChamadoDetalhe>("/chamados", {
        metodo: "POST",
        corpo,
      });
      const falhas: string[] = [];
      for (const a of arquivos) {
        try {
          await enviarArquivo(`/chamados/${chamado.id}/anexos`, a);
        } catch (e) {
          falhas.push(`${a.name}: ${(e as Error).message}`);
        }
      }
      return { chamado, falhas };
    },
    onSuccess: async ({ chamado, falhas }) => {
      await queryClient.invalidateQueries({ queryKey: ["chamados"] });
      await queryClient.invalidateQueries({ queryKey: ["catalogo"] });
      avisar({
        tipo: "sucesso",
        titulo: `Chamado #${chamado.codigo} criado`,
        mensagem: "Você acompanha as respostas por aqui.",
      });
      if (falhas.length)
        avisar({
          tipo: "erro",
          titulo: "Alguns anexos não foram enviados",
          mensagem: falhas.join(" · "),
        });
      fechar();
      navegar(`/chamados/${chamado.id}`);
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível criar o chamado",
        mensagem: e.message,
      }),
  });

  function enviar(e?: FormEvent) {
    e?.preventDefault();
    // escolhendo/trocando o assunto não há o que criar (o botão some; Ctrl + Enter também não vale)
    if (navegando || !pronto || criar.isPending) return;
    criar.mutate();
  }

  // "Voltar" em todas as etapas: Setor → Área → Assunto → formulário, um passo para trás
  const navegando = escolha === null || trocando;
  const areasNoSetor = useMemo(
    () =>
      new Set(
        itens
          .filter((i) => chaveSetor(i) === caminho.setor)
          .map((i) => i.grupo.id),
      ).size,
    [itens, caminho.setor],
  );
  function voltar() {
    if (!navegando) {
      // no formulário: desfaz a escolha e volta para a lista de assuntos da área
      setEscolha(null);
      setTrocando(false);
    } else if (caminho.area !== null && areasNoSetor > 1)
      setCaminho({ setor: caminho.setor, area: null });
    else if (caminho.setor !== null) setCaminho(INICIO);
    else fechar(); // primeira etapa: sai da criação
  }

  const rodape = (
    <>
      <Botao
        type="button"
        variante="fantasma"
        icone={<IconArrowLeft size={16} />}
        onClick={voltar}
        disabled={criar.isPending}
      >
        Voltar
      </Botao>
      <span className="mr-auto hidden min-w-0 truncate text-xs text-suave sm:block">
        {navegando
          ? "Escolha o assunto para continuar"
          : pronto
            ? "Ctrl + Enter também cria"
            : `Falta: ${faltando.join(", ")}`}
      </span>
      {/* durante a escolha do assunto não há o que criar ainda */}
      {!navegando && (
        <Botao
          type="submit"
          form={idForm}
          disabled={!pronto}
          carregando={criar.isPending}
        >
          Criar chamado
        </Botao>
      )}
    </>
  );

  return (
    <Modal
      aberto={aberto}
      aoFechar={fechar}
      titulo="Criar Chamado"
      largura="tela"
      rodape={rodape}
    >
      <form
        id={idForm}
        onSubmit={enviar}
        onKeyDown={(e) =>
          e.key === "Enter" && (e.ctrlKey || e.metaKey) && enviar()
        }
        {...soltar.props}
        className={cn(
          "flex flex-col gap-6 rounded-xl transition-shadow",
          soltar.sobre && "shadow-[0_0_0_3px_rgb(109_93_252/0.4)]",
        )}
      >
        {/* ---------- 1. assunto ---------- */}
        <Bloco
          numero={1}
          titulo="Assunto"
          ajuda={
            navegando
              ? "Diga sobre o que é o pedido: setor, área e assunto."
              : undefined
          }
          feito={!navegando}
        >
          {catalogo.error ? (
            <ErroCarregar erro={catalogo.error} />
          ) : catalogo.isPending ? (
            <div className="esqueleto h-40 rounded-2xl" />
          ) : (
            <GuiaAssunto
              itens={itens}
              escolha={escolha}
              aoEscolher={escolher}
              caminho={caminho}
              aoNavegar={setCaminho}
              trocando={trocando}
              setTrocando={setTrocando}
            />
          )}
        </Bloco>

        <AnimatePresence>
          {!navegando && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { duration: DURACAO.entrada, ease: EASE_SAIDA },
              }}
              exit={{
                opacity: 0,
                y: 6,
                transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
              }}
              className="flex flex-col gap-6 border-t border-borda pt-6"
            >
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-8">
                {/* ---------- 2. detalhes ---------- */}
                <Bloco
                  numero={2}
                  titulo="Detalhes do pedido"
                  ajuda="Quanto mais claro, mais rápido o atendimento."
                >
                  {item && (
                    <div className="flex flex-col gap-2.5">
                      {item && <AvisoRepeticao key={item.id} item={item} />}
                      {item?.descricao && (
                        <Aviso icone={<IconBulb size={18} />} tom="atencao">
                          {item.descricao}
                        </Aviso>
                      )}
                    </div>
                  )}
                  {escolha === OUTRO && (
                    <Campo
                      rotulo="Assunto (com suas palavras)"
                      required
                      maxLength={300}
                      placeholder="Resumo em uma frase"
                      value={assuntoLivre}
                      onChange={(e) => setAssuntoLivre(e.currentTarget.value)}
                    />
                  )}
                  <AreaTexto
                    rotulo="Descrição"
                    required
                    placeholder="O que aconteceu? Desde quando? Já tentou algo?"
                    value={descricao}
                    onChange={(e) => setDescricao(e.currentTarget.value)}
                    className="[&_textarea]:min-h-48 lg:[&_textarea]:min-h-72"
                  />
                </Bloco>

                <div className="flex flex-col gap-6">
                  {/* ---------- anexos ---------- */}
                  <Bloco
                    numero={3}
                    titulo="Anexos"
                    ajuda="Prints, documentos ou planilhas ajudam a equipe a entender."
                    etiqueta={<Etiqueta obrigatorio={!!item?.exige_anexo} />}
                  >
                    <div className="flex flex-col gap-1.5">
                      <SeletorArquivos
                        arquivos={arquivos}
                        aoMudar={setArquivos}
                        desabilitado={criar.isPending}
                      />
                      <span
                        className={cn(
                          "text-[11px]",
                          item?.exige_anexo && arquivos.length === 0
                            ? "font-medium text-amber-600 dark:text-amber-300"
                            : "text-suave",
                        )}
                      >
                        {item?.exige_anexo && arquivos.length === 0 && (
                          <>
                            <IconAlertTriangle
                              size={12}
                              className="mr-1 inline"
                            />
                            Este assunto exige pelo menos um anexo ·{" "}
                          </>
                        )}
                        Tamanho máximo por arquivo: 20 MB · também dá para
                        arrastar os arquivos para cá
                      </span>
                    </div>
                  </Bloco>

                  {/* ---------- operador: urgência ---------- */}
                  {ehOperador && (
                    <Bloco
                      numero={4}
                      titulo="Atendimento"
                      ajuda="Só a equipe de atendimento vê esta parte."
                    >
                      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 rounded-2xl border border-borda p-4">
                        <div className="min-w-56 flex-1">
                          <Selecao
                            rotulo="Urgência"
                            vazio={
                              item
                                ? `Do assunto (${NIVEIS[item.urgencia - 1].rotulo})`
                                : "Baixa (padrão)"
                            }
                            value={urgencia}
                            onChange={(e) => setUrgencia(e.currentTarget.value)}
                            opcoes={NIVEIS}
                          />
                        </div>
                        <div className="flex items-center gap-2 pb-2 text-xs text-suave">
                          {item && <span>Vai para {item.grupo.nome}</span>}
                          {prioridade && (
                            <SeloPrioridade prioridade={prioridade} />
                          )}
                        </div>
                      </div>
                    </Bloco>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Enter no meio do formulário não envia: só o botão Criar ou Ctrl + Enter */}
        <button type="submit" hidden disabled aria-hidden />
      </form>
    </Modal>
  );
}
