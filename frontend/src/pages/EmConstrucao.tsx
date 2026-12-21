import { IconArrowLeft, IconBarrierBlock, IconLock, IconMapPinOff, type Icon } from "@tabler/icons-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";

import { Bloco, Cartao, Pagina } from "@/components/Pagina";
import { BotaoLink } from "@/ui/Botao";
import { MOLA_VIVA } from "@/ui/movimento";

function Aviso({ icone: Icone, cor, titulo, texto, acao }: {
  icone: Icon;
  cor: string;
  titulo: string;
  texto: ReactNode;
  acao: ReactNode;
}) {
  return (
    <Bloco>
      <Cartao className="flex flex-col items-center gap-4 px-6 py-14 text-center">
        {/* ícone entra com um pequeno balanço (antecipação + overshoot) */}
        <motion.div
          initial={{ scale: 0.6, rotate: -12, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ ...MOLA_VIVA, delay: 0.15 }}
          className={`flex size-14 items-center justify-center rounded-2xl ${cor}`}
        >
          <Icone size={28} />
        </motion.div>
        <div>
          <p className="font-semibold">{titulo}</p>
          <p className="mt-1 max-w-sm text-sm text-suave">{texto}</p>
        </div>
        {acao}
      </Cartao>
    </Bloco>
  );
}

/** Telas que ainda vão ser feitas: mostra em qual parte do PLANO.md elas entram. */
export function EmConstrucao({ titulo, parte }: { titulo: string; parte: string }) {
  return (
    <Pagina titulo={titulo}>
      <Aviso
        icone={IconBarrierBlock}
        cor="bg-amber-500/12 text-amber-500"
        titulo="Em construção"
        texto={<>Esta tela entra na <strong className="text-texto">{parte}</strong> do plano.</>}
        acao={<BotaoLink to="/" tamanho="sm" icone={<IconArrowLeft size={14} />}>Voltar ao início</BotaoLink>}
      />
    </Pagina>
  );
}

export function NaoEncontrado() {
  return (
    <Pagina titulo="Página não encontrada">
      <Aviso
        icone={IconMapPinOff}
        cor="bg-superficie-2 text-suave"
        titulo="Este endereço não existe"
        texto="Confira o link ou volte ao início."
        acao={<BotaoLink to="/" tamanho="sm" icone={<IconArrowLeft size={14} />}>Voltar ao início</BotaoLink>}
      />
    </Pagina>
  );
}

export function SemPermissao({ para = "operadores" }: { para?: "operadores" | "administradores" }) {
  return (
    <Pagina titulo="Sem permissão">
      <Aviso
        icone={IconLock}
        cor="bg-rose-500/12 text-rose-500"
        titulo={`Esta tela é só para ${para}`}
        texto="Seu perfil não tem acesso a esta área."
        acao={<BotaoLink to="/chamados" tamanho="sm">{para === "operadores" ? "Ir para meus chamados" : "Ir para os chamados"}</BotaoLink>}
      />
    </Pagina>
  );
}
