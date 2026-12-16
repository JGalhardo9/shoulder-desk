/**
 * Porta de entrada: descobre na API se o login é pelo Okta ou o de demonstração (dev).
 * Só deixa o app abrir com uma sessão; senão mostra a tela de login.
 * - Okta: botão "Entrar com Okta" (conta da empresa).
 * - Demonstração: escolhe um dos usuários de teste (administrador, operador ou loja).
 */
import { useNomesTeste } from "@/auth/UsuarioContexto";
import {
  IconAlertTriangle,
  IconArrowRight,
  IconBuildingStore,
  IconHeadset,
  IconLogin2,
  IconShieldCheck,
  type Icon,
} from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";

import { definirUsuarioId } from "@/api/client";
import {
  carregarConfig,
  entrar,
  entrarDemonstracao,
  sessaoAtual,
  sessaoDemonstracao,
} from "@/auth/login";
import { VitrineChamados } from "@/auth/VitrineLogin";
import { Carregando } from "@/components/Pagina";
import { Botao } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { Logo } from "@/ui/Logo";
import { MOLA, MOLA_VIVA } from "@/ui/movimento";

type Estado =
  | { fase: "carregando" }
  | { fase: "liberado" }
  | { fase: "login"; modo: "dev" | "okta"; erro?: string };

export function PortaoLogin({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ fase: "carregando" });

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const cfg = await carregarConfig();
        if (cfg.modo === "dev") {
          if (vivo)
            setEstado(
              sessaoDemonstracao()
                ? { fase: "liberado" }
                : { fase: "login", modo: "dev" },
            );
          return;
        }
        const sessao = await sessaoAtual();
        if (vivo)
          setEstado(
            sessao ? { fase: "liberado" } : { fase: "login", modo: "okta" },
          );
      } catch (e) {
        if (vivo)
          setEstado({
            fase: "login",
            modo: "okta",
            erro: e instanceof Error ? e.message : String(e),
          });
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  if (estado.fase === "carregando") return <Carregando telaCheia />;
  if (estado.fase === "login")
    return (
      <TelaLogin
        erro={estado.erro}
        demonstracao={estado.modo === "dev"}
        aoEntrarDemonstracao={(id) => {
          definirUsuarioId(id);
          entrarDemonstracao();
          setEstado({ fase: "liberado" });
        }}
      />
    );
  return children;
}

/* ---------- tela ---------- */

const PERFIS_DEMONSTRACAO: {
  id: string;
  nome: string;
  papel: string;
  Icone: Icon;
  tom: string;
}[] = [
  {
    id: "3",
    nome: "Loja Teste 01",
    papel: "Solicitante",
    Icone: IconBuildingStore,
    tom: "bg-sky-500/12 text-sky-500",
  },
  {
    id: "2",
    nome: "Operador Teste",
    papel: "Operador",
    Icone: IconHeadset,
    tom: "bg-emerald-500/12 text-emerald-500",
  },
  {
    id: "1",
    nome: "Admin Teste",
    papel: "Administrador",
    Icone: IconShieldCheck,
    tom: "bg-marca-500/12 text-marca-500",
  },
];

/** Recorte de bilhete: dois "furos" em cima e embaixo, na linha do picote. */
const PICOTE = 64; // px da esquerda até o picote
const MASCARA_BILHETE = [
  `radial-gradient(circle 8px at ${PICOTE}px 0, #0000 97%, #000) top / 100% 51% no-repeat`,
  `radial-gradient(circle 8px at ${PICOTE}px 100%, #0000 97%, #000) bottom / 100% 51% no-repeat`,
].join(", ");

function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function TelaLogin({
  erro,
  titulo,
  mensagem,
  demonstracao = false,
  aoEntrarDemonstracao,
}: {
  erro?: string;
  titulo?: string;
  mensagem?: ReactNode;
  demonstracao?: boolean;
  aoEntrarDemonstracao?: (id: string) => void;
}) {
  const nomeTeste = useNomesTeste();
  const [indo, setIndo] = useState(false);
  const [escolhido, setEscolhido] = useState<string | null>(null);

  function escolher(id: string) {
    if (escolhido) return;
    setEscolhido(id);
    // dá tempo do carimbo aparecer antes de abrir o sistema
    window.setTimeout(() => aoEntrarDemonstracao?.(id), 750);
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <VitrineChamados />

      <main className="relative flex items-center justify-center overflow-hidden p-6 sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 left-1/2 size-[32rem] -translate-x-1/2 rounded-full bg-marca-500/15 blur-3xl lg:hidden"
        />
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1, transition: MOLA }}
          className="relative w-full max-w-sm"
        >
          <div className="mb-8 lg:hidden">
            <Logo tamanho="lg" animacao="entrada" />
          </div>

          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            {titulo ?? saudacao()}
            {!titulo && (
              <motion.span
                aria-hidden
                className="inline-block origin-[70%_80%]"
                animate={{ rotate: [0, 18, -8, 18, -4, 0] }}
                transition={{
                  duration: 1.4,
                  delay: 0.5,
                  repeat: Infinity,
                  repeatDelay: 4,
                }}
              >
                👋
              </motion.span>
            )}
          </h1>
          <p className="mt-1.5 text-sm text-suave">
            {mensagem ??
              (demonstracao
                ? "Escolha o seu bilhete de entrada."
                : "Entre com a sua conta da empresa.")}
          </p>

          {erro && (
            <p className="mt-5 flex items-start gap-2 rounded-xl bg-rose-500/10 px-3 py-2.5 text-left text-xs text-rose-700 dark:text-rose-300">
              <IconAlertTriangle size={15} className="mt-px shrink-0" />
              {erro}
            </p>
          )}

          {demonstracao ? (
            <>
              <ul className="mt-7 space-y-3">
                {PERFIS_DEMONSTRACAO.map((p) => ({
                  ...p,
                  nome: nomeTeste(p.id, p.nome),
                })).map((p, i) => (
                  <motion.li
                    key={p.id}
                    initial={{ opacity: 0, x: 30, rotate: 2 }}
                    animate={{
                      opacity: escolhido && escolhido !== p.id ? 0.35 : 1,
                      x: 0,
                      rotate: 0,
                      scale: escolhido === p.id ? 1.03 : 1,
                      transition: {
                        delay: escolhido ? 0 : 0.15 + i * 0.08,
                        ...MOLA,
                      },
                    }}
                  >
                    <BilhetePerfil
                      perfil={p}
                      carimbado={escolhido === p.id}
                      travado={Boolean(escolhido)}
                      aoEscolher={() => escolher(p.id)}
                    />
                  </motion.li>
                ))}
              </ul>
              <p className="mt-6 text-xs leading-relaxed text-suave">
                Ambiente de demonstração. No ar, cada pessoa entra com a conta
                da empresa (Okta) e o perfil vem da tela Acessos.
              </p>
            </>
          ) : (
            <Botao
              className="mt-7 h-11 w-full"
              icone={<IconLogin2 size={17} />}
              carregando={indo}
              onClick={() => {
                setIndo(true);
                entrar().catch(() => setIndo(false));
              }}
            >
              Entrar com Okta
            </Botao>
          )}
        </motion.div>
      </main>
    </div>
  );
}

function BilhetePerfil({
  perfil: p,
  carimbado,
  travado,
  aoEscolher,
}: {
  perfil: (typeof PERFIS_DEMONSTRACAO)[number];
  carimbado: boolean;
  travado: boolean;
  aoEscolher: () => void;
}) {
  return (
    <motion.button
      type="button"
      onClick={aoEscolher}
      disabled={travado}
      whileHover={travado ? undefined : { y: -3, rotate: -0.6 }}
      whileTap={travado ? undefined : { scale: 0.98 }}
      transition={MOLA_VIVA}
      style={{ mask: MASCARA_BILHETE, WebkitMask: MASCARA_BILHETE }}
      className="group relative flex w-full items-stretch overflow-hidden rounded-2xl border border-borda bg-superficie text-left transition-colors hover:border-marca-500/50 focus-visible:border-marca-500 focus-visible:outline-none disabled:cursor-default"
    >
      {/* canhoto */}
      <span
        className="grid shrink-0 place-items-center"
        style={{ width: PICOTE }}
      >
        <motion.span
          className={cn("grid size-10 place-items-center rounded-xl", p.tom)}
          whileHover={{ rotate: [0, -12, 10, 0] }}
          transition={{ duration: 0.5 }}
        >
          <p.Icone size={20} />
        </motion.span>
      </span>
      {/* picote */}
      <span
        aria-hidden
        className="my-2.5 w-0 border-l-2 border-dashed border-borda-forte"
      />
      <span className="min-w-0 flex-1 px-4 py-4">
        <span className="flex items-baseline gap-2">
          <span className="text-sm font-semibold">{p.papel}</span>
          <span className="truncate text-xs text-suave">{p.nome}</span>
        </span>
      </span>
      <span className="grid shrink-0 place-items-center pr-4">
        <IconArrowRight
          size={17}
          className="text-suave transition group-hover:translate-x-1 group-hover:text-marca-500"
        />
      </span>

      {/* brilho que passa no hover */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent opacity-0 group-hover:left-[110%] group-hover:opacity-100 group-hover:transition-[left,opacity] group-hover:duration-700 dark:via-white/10"
      />

      {/* carimbo ao escolher */}
      <AnimatePresence>
        {carimbado && (
          <motion.span
            initial={{ opacity: 0, scale: 2.2, rotate: -24 }}
            animate={{
              opacity: 1,
              scale: 1,
              rotate: -12,
              transition: MOLA_VIVA,
            }}
            className="absolute top-1/2 right-10 -translate-y-1/2 rounded-md border-2 border-emerald-500 px-2 py-0.5 text-[11px] font-black tracking-[0.2em] text-emerald-500 uppercase backdrop-blur-[1px]"
          >
            Liberado
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}
