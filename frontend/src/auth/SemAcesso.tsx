import { IconLogout, IconUserOff } from "@tabler/icons-react";
import { motion } from "motion/react";

import { Botao } from "@/ui/Botao";
import { MOLA } from "@/ui/movimento";

/** Entrou no Okta, mas o ShoulderDesk ainda não liberou (ou bloqueou) este e-mail. */
export function SemAcesso({
  mensagem,
  aoSair,
}: {
  mensagem: string;
  aoSair: () => void;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0, transition: MOLA }}
        className="w-full max-w-sm rounded-3xl border border-borda bg-superficie p-8 text-center shadow-2xl shadow-black/20"
      >
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-amber-500/12 text-amber-500">
          <IconUserOff size={22} />
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight">
          Sem acesso ao ShoulderDesk
        </h1>
        <p className="mt-1.5 text-sm text-suave">{mensagem}</p>
        <Botao
          variante="fantasma"
          className="mt-6 w-full"
          icone={<IconLogout size={16} />}
          onClick={aoSair}
        >
          Sair e entrar com outra conta
        </Botao>
      </motion.div>
    </div>
  );
}
