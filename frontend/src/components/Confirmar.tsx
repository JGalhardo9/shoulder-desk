import type { ReactNode } from "react";

import { Botao } from "@/ui/Botao";
import { Modal } from "@/ui/Modal";

/** Confirmação de ação destrutiva (apagar, revogar). O botão fica ocupado enquanto a ação roda. */
export function Confirmar({
  aberto,
  titulo,
  rotuloAcao,
  icone,
  carregando,
  aoConfirmar,
  aoFechar,
  children,
}: {
  aberto: boolean;
  titulo: string;
  rotuloAcao: string;
  icone?: ReactNode;
  carregando?: boolean;
  aoConfirmar: () => void;
  aoFechar: () => void;
  children: ReactNode;
}) {
  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={titulo}
      rodape={
        <>
          <Botao type="button" variante="fantasma" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao type="button" variante="perigo" icone={icone} carregando={carregando} onClick={aoConfirmar}>
            {rotuloAcao}
          </Botao>
        </>
      }
    >
      <div className="text-sm">{children}</div>
    </Modal>
  );
}
