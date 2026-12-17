/**
 * Ver imagens e PDFs do chamado sem sair da tela (nem baixar).
 *
 * Abre como painel flutuante no canto: a página continua utilizável, então dá
 * para escrever a resposta olhando a imagem. "Ampliar" leva para tela cheia.
 * Setas ← → passam pelos arquivos do chamado (fora de campos de texto); Esc fecha.
 */
import { useQuery } from "@tanstack/react-query";
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconLoader2,
  IconX,
} from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { baixarAnexo, urlAnexo } from "@/api/client";
import type { Anexo } from "@/api/tipos";
import { cn } from "@/ui/cn";
import { formatarBytes } from "@/ui/formato";
import { MOLA } from "@/ui/movimento";

export const ehImagem = (a: Anexo) => a.content_type.startsWith("image/");
export const ehPdf = (a: Anexo) => a.content_type === "application/pdf";
export const podeVisualizar = (a: Anexo) => ehImagem(a) || ehPdf(a);

/** URL local do arquivo (carregada uma vez e guardada). */
export function useUrlAnexo(anexo: Anexo, ativo = true) {
  return useQuery({
    queryKey: ["anexo-url", anexo.id],
    queryFn: () => urlAnexo(anexo.id, anexo.content_type),
    enabled: ativo,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

const Contexto = createContext<((a: Anexo) => void) | null>(null);

/** Abre o visualizador; fora do provedor, devolve null (aí o anexo só baixa). */
export const useAbrirAnexo = () => useContext(Contexto);

const ContextoAberto = createContext(false);

/** true enquanto o visualizador está aberto (o botão do Claude se esconde, pois ocupam o mesmo canto). */
export const useVisualizadorAberto = () => useContext(ContextoAberto);

export function VisualizadorProvider({ anexos, children }: { anexos: Anexo[]; children: ReactNode }) {
  const visiveis = useMemo(() => anexos.filter(podeVisualizar), [anexos]);
  const [atualId, setAtualId] = useState<number | null>(null);
  const [cheio, setCheio] = useState(false);
  const indice = visiveis.findIndex((a) => a.id === atualId);
  const atual = indice >= 0 ? visiveis[indice] : null;

  const abrir = useCallback((a: Anexo) => setAtualId(a.id), []);
  const fechar = () => {
    setAtualId(null);
    setCheio(false);
  };
  const ir = (d: -1 | 1) => visiveis.length > 1 && setAtualId(visiveis[(indice + d + visiveis.length) % visiveis.length].id);

  useEffect(() => {
    if (!atual) return;
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement;
      const digitando = ["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName) || alvo.isContentEditable;
      if (e.key === "Escape" && (cheio || !digitando)) fechar();
      if (digitando) return;
      if (e.key === "ArrowRight") ir(1);
      if (e.key === "ArrowLeft") ir(-1);
    }
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  });

  return (
    <Contexto.Provider value={abrir}>
      <ContextoAberto.Provider value={atual !== null}>{children}</ContextoAberto.Provider>
      <AnimatePresence>
        {atual && (
          <>
            {cheio && (
              <motion.div
                key="fundo"
                className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setCheio(false)}
              />
            )}
            <motion.div
              key="painel"
              role="dialog"
              aria-modal={cheio}
              aria-label={`Visualizar ${atual.nome_arquivo}`}
              layout
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: MOLA }}
              exit={{ opacity: 0, y: 16, scale: 0.97, transition: { duration: 0.15 } }}
              transition={MOLA}
              className={cn(
                "fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-borda bg-superficie shadow-2xl shadow-black/40",
                cheio
                  ? "inset-4 sm:inset-8"
                  : "right-4 bottom-4 left-4 h-[min(62dvh,560px)] sm:left-auto sm:w-[min(46vw,620px)]",
              )}
            >
              <header className="flex items-center gap-2 border-b border-borda px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{atual.nome_arquivo}</p>
                  <p className="text-[11px] text-suave">
                    {formatarBytes(atual.tamanho_bytes)} · enviado por {atual.enviado_por.nome}
                    {visiveis.length > 1 && ` · ${indice + 1} de ${visiveis.length}`}
                  </p>
                </div>
                {visiveis.length > 1 && (
                  <>
                    <BotaoPainel rotulo="Anterior (←)" onClick={() => ir(-1)}>
                      <IconChevronLeft size={17} />
                    </BotaoPainel>
                    <BotaoPainel rotulo="Próximo (→)" onClick={() => ir(1)}>
                      <IconChevronRight size={17} />
                    </BotaoPainel>
                  </>
                )}
                <BotaoPainel rotulo="Baixar" onClick={() => void baixarAnexo(atual.id, atual.nome_arquivo, atual.content_type)}>
                  <IconDownload size={16} />
                </BotaoPainel>
                <BotaoPainel rotulo={cheio ? "Reduzir (volta ao canto)" : "Ampliar"} onClick={() => setCheio((c) => !c)}>
                  {cheio ? <IconArrowsMinimize size={16} /> : <IconArrowsMaximize size={16} />}
                </BotaoPainel>
                <BotaoPainel rotulo="Fechar (Esc)" onClick={fechar}>
                  <IconX size={17} />
                </BotaoPainel>
              </header>
              <Conteudo key={atual.id} anexo={atual} aoAmpliar={() => setCheio(true)} cheio={cheio} />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </Contexto.Provider>
  );
}

function BotaoPainel({ rotulo, onClick, children }: { rotulo: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={rotulo}
      aria-label={rotulo}
      onClick={onClick}
      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-suave transition-colors hover:bg-superficie-2 hover:text-texto"
    >
      {children}
    </button>
  );
}

function Conteudo({ anexo, aoAmpliar, cheio }: { anexo: Anexo; aoAmpliar: () => void; cheio: boolean }) {
  const { data: url, error } = useUrlAnexo(anexo);
  if (error) return <p className="m-auto p-6 text-center text-sm text-suave">Não foi possível abrir o arquivo: {(error as Error).message}</p>;
  if (!url)
    return (
      <span className="m-auto text-suave">
        <IconLoader2 className="animate-spin" />
      </span>
    );
  if (ehPdf(anexo)) return <iframe src={url} title={anexo.nome_arquivo} className="size-full flex-1 bg-white" />;
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center bg-[repeating-conic-gradient(var(--superficie-2)_0_25%,transparent_0_50%)] bg-[length:16px_16px] p-3">
      <img
        src={url}
        alt={anexo.nome_arquivo}
        onDoubleClick={cheio ? undefined : aoAmpliar}
        className={cn("max-h-full max-w-full rounded-lg object-contain shadow-lg", !cheio && "cursor-zoom-in")}
        title={cheio ? undefined : "Clique duas vezes para ampliar"}
      />
    </div>
  );
}

/** Miniatura clicável de uma imagem anexada (aparece direto na conversa). */
export function MiniaturaImagem({ anexo }: { anexo: Anexo }) {
  const abrir = useAbrirAnexo();
  const { data: url, error } = useUrlAnexo(anexo);
  return (
    <motion.button
      type="button"
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.97 }}
      transition={MOLA}
      onClick={() => abrir?.(anexo)}
      title={`Ver ${anexo.nome_arquivo}`}
      className="group relative h-28 w-40 overflow-hidden rounded-xl border border-borda bg-superficie-2 transition-colors hover:border-marca-500/50"
    >
      {url ? (
        <img src={url} alt={anexo.nome_arquivo} className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />
      ) : (
        <span className="flex size-full items-center justify-center text-xs text-suave">{error ? "não abriu" : <IconLoader2 size={16} className="animate-spin" />}</span>
      )}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pt-4 pb-1 text-left text-[10.5px] text-white">
        {anexo.nome_arquivo}
      </span>
    </motion.button>
  );
}
