import { useGSAP } from "@gsap/react";
import { IconChevronDown, IconMenu2, IconMoon, IconSun, IconTicket, IconX } from "@tabler/icons-react";
import gsap from "gsap";
import { useLenis } from "lenis/react";
import { AnimatePresence, LayoutGroup, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useOutlet } from "react-router";

import { useUsuario } from "@/auth/UsuarioContexto";
import { MenuUsuario } from "@/layout/MenuUsuario";
import { MENU_OPERADOR, MENU_SOLICITANTE, type ItemMenu } from "@/layout/menu";
import { BotaoIcone } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { Selo } from "@/ui/Controles";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA, MOLA_VIVA, prefereMenosMovimento } from "@/ui/movimento";
import { useTema } from "@/ui/Tema";

function ativo(caminho: string | undefined, atual: string): boolean {
  if (!caminho) return false;
  return caminho === "/" ? atual === "/" : atual === caminho;
}

/* ---------- menu lateral ---------- */

function LinkMenu({ item, atual, aoNavegar, filho }: {
  item: ItemMenu;
  atual: string;
  aoNavegar: () => void;
  filho?: boolean;
}) {
  const Icone = item.icone;
  const eAtivo = ativo(item.caminho, atual);
  return (
    <Link
      to={item.caminho ?? "/"}
      onClick={aoNavegar}
      aria-current={eAtivo ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-150",
        filho ? "h-8 pl-9 text-[13px]" : "h-10",
        eAtivo ? "font-medium text-texto" : "text-suave hover:text-texto",
      )}
    >
      {/* Continuidade: um único indicador desliza até o item ativo (layoutId). */}
      {eAtivo && (
        <motion.span layoutId="menu-ativo" transition={MOLA} className="absolute inset-0 rounded-xl bg-superficie-2 ring-1 ring-borda">
          <span className="absolute top-1/2 left-0 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-marca-500" />
        </motion.span>
      )}
      {Icone && <Icone size={18} stroke={1.7} className={cn("relative shrink-0", eAtivo && "text-marca-400")} />}
      {/* ação secundária: o texto anda 2 px no hover */}
      <span className="relative truncate transition-transform duration-200 ease-saida group-hover:translate-x-0.5">
        {item.rotulo}
      </span>
    </Link>
  );
}

function GrupoMenu({ item, atual, aoNavegar }: { item: ItemMenu; atual: string; aoNavegar: () => void }) {
  const temAtivo = item.filhos!.some((f) => ativo(f.caminho, atual));
  const [aberto, setAberto] = useState(temAtivo);
  const Icone = item.icone;

  useEffect(() => {
    if (temAtivo) setAberto(true);
  }, [temAtivo]);

  return (
    <div>
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-expanded={aberto}
        className="group flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-suave transition-colors hover:text-texto"
      >
        {Icone && <Icone size={18} stroke={1.7} className={cn("shrink-0", temAtivo && "text-marca-400")} />}
        <span className="flex-1 text-left transition-transform duration-200 ease-saida group-hover:translate-x-0.5">
          {item.rotulo}
        </span>
        <motion.span animate={{ rotate: aberto ? 180 : 0 }} transition={MOLA}>
          <IconChevronDown size={15} />
        </motion.span>
      </button>
      {/* Masking: os filhos são revelados pela altura do grupo, não aparecem do nada. */}
      <AnimatePresence initial={false}>
        {aberto && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1, transition: { duration: DURACAO.base, ease: EASE_SAIDA } }}
            exit={{ height: 0, opacity: 0, transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
            className="relative overflow-hidden"
          >
            <span className="absolute top-1 bottom-1 left-[21px] w-px bg-borda" aria-hidden />
            <div className="flex flex-col gap-0.5 py-1">
              {item.filhos!.map((f) => (
                <LinkMenu key={f.rotulo} item={f} atual={atual} aoNavegar={aoNavegar} filho />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <motion.span
        whileHover={{ rotate: -8, scale: 1.06 }}
        transition={MOLA_VIVA}
        className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-marca-400 to-marca-700 text-white shadow-lg shadow-marca-500/30"
      >
        <IconTicket size={20} />
      </motion.span>
      <span className="text-[15px] font-semibold tracking-tight">ShoulderDesk</span>
    </Link>
  );
}

function ConteudoMenu({ aoNavegar }: { aoNavegar: () => void }) {
  const { ehOperador } = useUsuario();
  const { pathname } = useLocation();
  const menu = ehOperador ? MENU_OPERADOR : MENU_SOLICITANTE;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Logo />
      </div>
      <p className="px-6 pt-2 pb-2 text-[11px] font-medium tracking-wider text-suave/70 uppercase">Menu</p>
      {/* data-lenis-prevent: o menu rola sozinho, sem a rolagem suave da página */}
      <nav data-lenis-prevent className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Principal">
        <div className="flex flex-col gap-0.5">
          {menu.map((item) =>
            item.filhos ? (
              <GrupoMenu key={item.rotulo} item={item} atual={pathname} aoNavegar={aoNavegar} />
            ) : (
              <LinkMenu key={item.rotulo} item={item} atual={pathname} aoNavegar={aoNavegar} />
            ),
          )}
        </div>
      </nav>
      <div className="m-3 rounded-xl border border-dashed border-borda-forte p-3 text-xs text-suave">
        <Selo cor="amarelo" ponto>
          desenvolvimento
        </Selo>
        <p className="mt-2 leading-relaxed">Usuários de teste e banco local. O login entra na parte 11.</p>
      </div>
    </div>
  );
}

/* ---------- topo ---------- */

function BotaoTema() {
  const { tema, alternar } = useTema();
  return (
    <BotaoIcone rotulo={tema === "escuro" ? "Usar tema claro" : "Usar tema escuro"} onClick={alternar}>
      {/* Arco: o ícone sai girando e o outro entra girando do lado oposto. */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={tema}
          initial={{ rotate: -90, scale: 0.5, opacity: 0 }}
          animate={{ rotate: 0, scale: 1, opacity: 1 }}
          exit={{ rotate: 90, scale: 0.5, opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_SAIDA }}
        >
          {tema === "escuro" ? <IconSun size={18} /> : <IconMoon size={18} />}
        </motion.span>
      </AnimatePresence>
    </BotaoIcone>
  );
}

/* ---------- fundo ---------- */

/** Luzes do fundo: derivam devagar (ação secundária que dá vida sem distrair). */
function Fundo() {
  const raiz = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      if (prefereMenosMovimento()) return;
      gsap.to("[data-luz='1']", { xPercent: 12, yPercent: 8, duration: 14, ease: "sine.inOut", repeat: -1, yoyo: true });
      gsap.to("[data-luz='2']", { xPercent: -10, yPercent: 12, duration: 18, ease: "sine.inOut", repeat: -1, yoyo: true });
    },
    { scope: raiz },
  );
  return (
    <div ref={raiz} aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div data-luz="1" className="absolute -top-40 left-1/4 size-[560px] rounded-full bg-brilho blur-[120px]" />
      <div data-luz="2" className="absolute top-1/3 -right-40 size-[480px] rounded-full bg-fuchsia-500/[0.06] blur-[120px]" />
      {/* grade sutil que some nas bordas */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,var(--borda)_1px,transparent_1px),linear-gradient(to_bottom,var(--borda)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_top,black_10%,transparent_60%)] bg-[size:48px_48px] opacity-60" />
    </div>
  );
}

/* ---------- layout ---------- */

export function AppLayout() {
  const [gaveta, setGaveta] = useState(false);
  const [rolou, setRolou] = useState(false);
  const { pathname } = useLocation();
  const outlet = useOutlet();
  const lenis = useLenis();
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (y) => setRolou(y > 8));

  // nova página começa do topo
  useEffect(() => {
    if (lenis) lenis.scrollTo(0, { immediate: true });
    else window.scrollTo(0, 0);
  }, [pathname, lenis]);

  return (
    <div className="min-h-dvh">
      <Fundo />

      {/* menu fixo (telas grandes) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-borda bg-superficie/60 backdrop-blur-xl lg:block">
        <LayoutGroup id="menu-fixo">
          <ConteudoMenu aoNavegar={() => {}} />
        </LayoutGroup>
      </aside>

      {/* menu em gaveta (celular) */}
      <AnimatePresence>
        {gaveta && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setGaveta(false)}
            />
            <motion.aside
              className="absolute inset-y-0 left-0 w-72 border-r border-borda bg-superficie"
              initial={{ x: "-100%" }}
              animate={{ x: 0, transition: MOLA }}
              exit={{ x: "-100%", transition: { duration: DURACAO.base, ease: EASE_ENTRADA } }}
            >
              <BotaoIcone rotulo="Fechar menu" onClick={() => setGaveta(false)} className="absolute top-3.5 right-3">
                <IconX size={18} />
              </BotaoIcone>
              <LayoutGroup id="menu-gaveta">
                <ConteudoMenu aoNavegar={() => setGaveta(false)} />
              </LayoutGroup>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="lg:pl-64">
        <header
          className={cn(
            "sticky top-0 z-20 flex h-16 items-center gap-3 px-4 transition-[background-color,box-shadow,border-color] duration-300 sm:px-8",
            "border-b",
            rolou ? "border-borda bg-fundo/70 shadow-sm shadow-black/5 backdrop-blur-xl" : "border-transparent",
          )}
        >
          <BotaoIcone rotulo="Abrir menu" onClick={() => setGaveta(true)} className="lg:hidden">
            <IconMenu2 size={20} />
          </BotaoIcone>
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <BotaoTema />
            <span className="mx-1.5 h-6 w-px bg-borda" aria-hidden />
            <MenuUsuario />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 pt-4 pb-16 sm:px-8">
          {/* Troca de página: a antiga sai rápido, a nova entra assentando. */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: DURACAO.entrada, ease: EASE_SAIDA } }}
              exit={{ opacity: 0, y: -6, filter: "blur(2px)", transition: { duration: DURACAO.micro, ease: EASE_ENTRADA } }}
            >
              {outlet}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
