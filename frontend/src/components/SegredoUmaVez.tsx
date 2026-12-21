/**
 * Mostra um segredo (token de API, segredo de webhook) que a API devolve uma única vez.
 * Fica num modal que só fecha pelo botão "Já guardei", com botão de copiar e aviso claro.
 */
import { IconAlertTriangle, IconCheck, IconCopy } from "@tabler/icons-react";
import { useState } from "react";

import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { Modal } from "@/ui/Modal";

export function SegredoUmaVez({
  titulo,
  segredo,
  explicacao,
  aoFechar,
}: {
  titulo: string;
  /** null = modal fechado */
  segredo: string | null;
  explicacao: string;
  aoFechar: () => void;
}) {
  const avisar = useAvisos();
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    if (!segredo) return;
    try {
      await navigator.clipboard.writeText(segredo);
      setCopiado(true);
      avisar({ tipo: "sucesso", mensagem: "Copiado para a área de transferência." });
    } catch {
      avisar({ tipo: "erro", mensagem: "Não foi possível copiar. Selecione o texto e copie à mão." });
    }
  }

  function fechar() {
    setCopiado(false);
    aoFechar();
  }

  return (
    <Modal
      aberto={segredo !== null}
      aoFechar={fechar}
      titulo={titulo}
      largura="lg"
      rodape={
        <Botao type="button" onClick={fechar}>
          Já guardei
        </Botao>
      }
    >
      <div className="flex flex-col gap-4">
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200"
        >
          <IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>
            <strong className="font-semibold">Ele aparece só agora.</strong> {explicacao}
          </span>
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
          <code
            className="min-w-0 flex-1 rounded-xl border border-borda bg-superficie-2 px-3 py-2.5 font-mono text-xs break-all select-all"
            aria-label="Valor secreto"
          >
            {segredo}
          </code>
          <Botao
            type="button"
            variante="secundario"
            icone={copiado ? <IconCheck size={16} /> : <IconCopy size={16} />}
            onClick={copiar}
            data-autofocus
          >
            {copiado ? "Copiado" : "Copiar"}
          </Botao>
        </div>
      </div>
    </Modal>
  );
}
