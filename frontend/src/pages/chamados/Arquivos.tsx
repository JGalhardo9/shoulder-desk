import {
  IconDownload,
  IconEye,
  IconFile,
  IconFileTypePdf,
  IconPaperclip,
  IconPhoto,
  IconX,
} from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState, type DragEvent } from "react";

import { baixarAnexo } from "@/api/client";
import type { Anexo } from "@/api/tipos";
import { LIMITE_ANEXO_BYTES } from "@/pages/chamados/comum";
import { useAvisos } from "@/ui/Avisos";
import { cn } from "@/ui/cn";
import { formatarBytes } from "@/ui/formato";
import { MOLA_VIVA } from "@/ui/movimento";
import {
  ehImagem,
  MiniaturaImagem,
  podeVisualizar,
  useAbrirAnexo,
} from "@/pages/chamados/Visualizador";

function IconeArquivo({ tipo }: { tipo: string }) {
  if (tipo.startsWith("image/")) return <IconPhoto size={16} />;
  if (tipo === "application/pdf") return <IconFileTypePdf size={16} />;
  return <IconFile size={16} />;
}

/** Anexo já enviado: imagem e PDF abrem na própria tela; o resto baixa. */
export function ChipAnexo({ anexo }: { anexo: Anexo }) {
  const avisar = useAvisos();
  const abrir = useAbrirAnexo();
  const [baixando, setBaixando] = useState(false);
  const ver = abrir && podeVisualizar(anexo);
  return (
    <motion.button
      type="button"
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.97 }}
      transition={MOLA_VIVA}
      title={ver ? `Ver ${anexo.nome_arquivo}` : `Baixar ${anexo.nome_arquivo}`}
      onClick={async () => {
        if (ver) return abrir(anexo);
        setBaixando(true);
        try {
          await baixarAnexo(anexo.id, anexo.nome_arquivo, anexo.content_type);
        } catch (e) {
          avisar({
            tipo: "erro",
            titulo: "Não foi possível baixar",
            mensagem: (e as Error).message,
          });
        } finally {
          setBaixando(false);
        }
      }}
      className="group inline-flex max-w-64 items-center gap-2 rounded-lg border border-borda bg-superficie px-2.5 py-1.5 text-xs transition-colors hover:border-marca-500/40"
    >
      <span className="text-suave group-hover:text-marca-400">
        <IconeArquivo tipo={anexo.content_type} />
      </span>
      <span className="truncate">{anexo.nome_arquivo}</span>
      <span className="shrink-0 text-suave">
        {formatarBytes(anexo.tamanho_bytes)}
      </span>
      {ver ? (
        <IconEye size={14} className="shrink-0 text-suave" />
      ) : (
        <IconDownload
          size={14}
          className={cn("shrink-0 text-suave", baixando && "animate-bounce")}
        />
      )}
    </motion.button>
  );
}

/** Anexos de uma mensagem: imagens em miniatura (já à vista), os demais como etiqueta. */
export function ListaAnexos({
  anexos,
  className,
}: {
  anexos: Anexo[];
  className?: string;
}) {
  if (anexos.length === 0) return null;
  const imagens = anexos.filter(ehImagem);
  const outros = anexos.filter((a) => !ehImagem(a));
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {imagens.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {imagens.map((a) => (
            <MiniaturaImagem key={a.id} anexo={a} />
          ))}
        </div>
      )}
      {outros.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {outros.map((a) => (
            <ChipAnexo key={a.id} anexo={a} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Descarta (avisando) os arquivos acima de 20 MB. */
export function validarArquivos(
  lista: FileList,
  avisar: ReturnType<typeof useAvisos>,
): File[] {
  return [...lista].filter((f) => {
    if (f.size > LIMITE_ANEXO_BYTES) {
      avisar({
        tipo: "erro",
        titulo: "Arquivo grande demais",
        mensagem: `“${f.name}” passa de 20 MB.`,
      });
      return false;
    }
    return true;
  });
}

/** Botão "Anexar": abre a escolha de arquivos (já descarta os acima de 20 MB). */
export function BotaoAnexar({
  aoEscolher,
  desabilitado,
  soIcone,
}: {
  aoEscolher: (arquivos: File[]) => void;
  desabilitado?: boolean;
  soIcone?: boolean;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const avisar = useAvisos();
  return (
    <>
      <input
        ref={entrada}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          if (e.currentTarget.files)
            aoEscolher(validarArquivos(e.currentTarget.files, avisar));
          e.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        disabled={desabilitado}
        onClick={() => entrada.current?.click()}
        title="Anexar arquivos (até 20 MB cada)"
        aria-label="Anexar arquivos"
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg text-xs text-suave transition-colors hover:bg-superficie-2 hover:text-texto disabled:opacity-50",
          soIcone ? "w-8 justify-center" : "px-2.5",
        )}
      >
        <IconPaperclip size={15} />
        {!soIcone && "Anexar"}
      </button>
    </>
  );
}

/** Arquivos escolhidos e ainda não enviados (com botão de remover). */
export function ListaArquivos({
  arquivos,
  aoMudar,
}: {
  arquivos: File[];
  aoMudar: (arquivos: File[]) => void;
}) {
  return (
    <AnimatePresence initial={false}>
      {arquivos.map((f, i) => (
        <motion.span
          key={`${f.name}-${f.size}-${f.lastModified}`}
          layout
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1, transition: MOLA_VIVA }}
          exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.12 } }}
          className="inline-flex max-w-56 items-center gap-1.5 rounded-lg bg-marca-500/10 py-1 pr-1 pl-2.5 text-xs text-marca-700 dark:text-marca-300"
        >
          <span className="truncate">{f.name}</span>
          <span className="shrink-0 opacity-70">{formatarBytes(f.size)}</span>
          <button
            type="button"
            aria-label={`Remover ${f.name}`}
            onClick={() => aoMudar(arquivos.filter((_, j) => j !== i))}
            className="rounded p-0.5 hover:bg-marca-500/20"
          >
            <IconX size={12} />
          </button>
        </motion.span>
      ))}
    </AnimatePresence>
  );
}

/** Botão "Anexar" + arquivos escolhidos, lado a lado. */
export function SeletorArquivos({
  arquivos,
  aoMudar,
  desabilitado,
}: {
  arquivos: File[];
  aoMudar: (arquivos: File[]) => void;
  desabilitado?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <BotaoAnexar
        aoEscolher={(novos) => aoMudar([...arquivos, ...novos])}
        desabilitado={desabilitado}
      />
      <ListaArquivos arquivos={arquivos} aoMudar={aoMudar} />
    </div>
  );
}

/** Área que aceita arquivos arrastados (destaca enquanto o arquivo está por cima). */
export function useSoltarArquivos(aoSoltar: (lista: FileList) => void) {
  const [sobre, setSobre] = useState(false);
  return {
    sobre,
    props: {
      onDragOver: (e: DragEvent) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setSobre(true);
        }
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(false);
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setSobre(false);
        if (e.dataTransfer.files.length) aoSoltar(e.dataTransfer.files);
      },
    },
  };
}
