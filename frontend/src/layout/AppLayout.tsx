import { useGSAP } from "@gsap/react";
import {
  IconChevronDown,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconMenu2,
  IconMoon,
  IconSun,
  IconX,
} from "@tabler/icons-react";
import gsap from "gsap";
import { useLenis } from "lenis/react";
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useMotionValueEvent,
  useScroll,
} from "motion/react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Link, useLocation, useOutlet } from "react-router";

import { useUsuario } from "@/auth/UsuarioContexto";
import { MenuUsuario } from "@/layout/MenuUsuario";
import { Logo as LogoMarca, MarcaLogo } from "@/ui/Logo";
import { Sino } from "@/layout/Sino";
import { useTempoReal, type EstadoTempoReal } from "@/api/tempoReal";
import {
  MENU_ADMIN,
  MENU_OPERADOR,
  MENU_SOLICITANTE,
  type ItemMenu,
} from "@/layout/menu";
import { useAprovacoesPendentes } from "@/pages/chamados/Aprovacao";
import { BotaoIcone } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { Selo } from "@/ui/Controles";
import {
  DURACAO,
  EASE_ENTRADA,
  EASE_SAIDA,
  MOLA,
  MOLA_VIVA,
  prefereMenosMovimento,
} from "@/ui/movimento";
import { useTema } from "@/ui/Tema";

function ativo(caminho: string | undefined, atual: string): boolean {
  if (!caminho) return false;
  return caminho === "/" ? atual === "/" : atual === caminho;
}

/* ---------- menu lateral ---------- */

/** Menu recolhido (só ícones) nas telas grandes; a gaveta do celular é sempre aberta. */
const Recolhido = createContext(false);
const CHAVE_RECOLHIDO = "shoulderdesk.menuRecolhido";

function LinkMenu({
  item,
  atual,
  aoNavegar,
  filho,
  contador,
}: {
  item: ItemMenu;
  atual: string;
  aoNavegar: () => void;
  filho?: boolean;
  contador?: number;
}) {
  const Icone = item.icone;
  const eAtivo = ativo(item.caminho, atual);
  const recolhido = useContext(Recolhido) && !filho;
  return (
    <Link
      to={item.caminho ?? "/"}
      onClick={aoNavegar}
      aria-current={eAtivo ? "page" : undefined}
      title={recolhido ? item.rotulo : undefined}
      aria-label={recolhido ? item.rotulo : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-150",
        filho ? "h-8 pl-9 text-[13px]" : "h-10",
        recolhido && "justify-center px-0",
        eAtivo ? "font-medium text-texto" : "text-suave hover:text-texto",
      )}
    >
      {/* Continuidade: um único indicador desliza até o item ativo (layoutId). */}
      {eAtivo && (
        <motion.span
          layoutId="menu-ativo"
          transition={MOLA}
          className="absolute inset-0 rounded-xl bg-superficie-2 ring-1 ring-borda"
        >
          <span className="absolute top-1/2 left-0 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-marca-500" />
        </motion.span>
      )}
      {Icone && (
        <Icone
          size={18}
          stroke={1.7}
          className={cn("relative shrink-0", eAtivo && "text-marca-400")}
        />
      )}
      {/* ação secundária: o texto anda 2 px no hover */}
      {!recolhido && (
        <span className="relative truncate transition-transform duration-200 ease-saida group-hover:translate-x-0.5">
          {item.rotulo}
        </span>
      )}
      {/* recolhido: o contador vira uma bolinha no canto do ícone */}
      {recolhido && !!contador && (
        <span className="absolute top-1.5 right-3 size-2.5 rounded-full bg-amber-500 ring-2 ring-superficie" />
      )}
      <AnimatePresence>
        {!recolhido && !!contador && (
          <motion.span
            key="contador"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={MOLA_VIVA}
            className="relative ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-amber-500 px-1.5 text-[11px] leading-none font-semibold text-white tabular-nums"
            aria-label={`${contador} esperando você`}
          >
            {contador > 9 ? "9+" : contador}
          </motion.span>
        )}
      </AnimatePresence>
    </Link>
  );
}

function GrupoMenu({
  item,
  atual,
  aoNavegar,
}: {
  item: ItemMenu;
  atual: string;
  aoNavegar: () => void;
}) {
  const temAtivo = item.filhos!.some((f) => ativo(f.caminho, atual));
  const [aberto, setAberto] = useState(temAtivo);
  const Icone = item.icone;
  const recolhido = useContext(Recolhido);

  useEffect(() => {
    if (temAtivo) setAberto(true);
  }, [temAtivo]);

  if (recolhido)
    return <GrupoFlutuante item={item} atual={atual} temAtivo={temAtivo} />;

  return (
    <div>
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-expanded={aberto}
        className="group flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-suave transition-colors hover:text-texto"
      >
        {Icone && (
          <Icone
            size={18}
            stroke={1.7}
            className={cn("shrink-0", temAtivo && "text-marca-400")}
          />
        )}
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
            className="relative overflow-hidden"
          >
            <span
              className="absolute top-1 bottom-1 left-[21px] w-px bg-borda"
              aria-hidden
            />
            <div className="flex flex-col gap-0.5 py-1">
              {item.filhos!.map((f) => (
                <LinkMenu
                  key={f.rotulo}
                  item={f}
                  atual={atual}
                  aoNavegar={aoNavegar}
                  filho
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Menu recolhido: o grupo abre uma lista ao lado do ícone (fecha ao clicar fora ou escolher). */
function GrupoFlutuante({
  item,
  atual,
  temAtivo,
}: {
  item: ItemMenu;
  atual: string;
  temAtivo: boolean;
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const Icone = item.icone;

  useEffect(() => {
    if (!pos) return;
    const fora = (e: MouseEvent) =>
      !lista.current?.contains(e.target as Node) &&
      !botao.current?.contains(e.target as Node) &&
      setPos(null);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setPos(null);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [pos]);

  function alternar() {
    if (pos) return setPos(null);
    const r = botao.current!.getBoundingClientRect();
    setPos({
      top: Math.min(r.top, window.innerHeight - 380),
      left: r.right + 10,
    });
  }

  return (
    <div>
      <button
        ref={botao}
        type="button"
        onClick={alternar}
        aria-expanded={Boolean(pos)}
        aria-label={item.rotulo}
        title={item.rotulo}
        className={cn(
          "relative flex h-10 w-full items-center justify-center rounded-xl text-suave transition-colors hover:bg-superficie-2 hover:text-texto",
          (pos || temAtivo) && "bg-superficie-2 text-texto",
        )}
      >
        {Icone && (
          <Icone
            size={18}
            stroke={1.7}
            className={cn(temAtivo && "text-marca-400")}
          />
        )}
        <IconChevronDown
          size={10}
          className="absolute right-1.5 bottom-1.5 -rotate-90 text-suave/70"
        />
      </button>
      <AnimatePresence>
        {pos && (
          <motion.div
            ref={lista}
            data-lenis-prevent
            initial={{ opacity: 0, x: -6, scale: 0.98 }}
            animate={{
              opacity: 1,
              x: 0,
              scale: 1,
              transition: { duration: DURACAO.micro, ease: EASE_SAIDA },
            }}
            exit={{
              opacity: 0,
              x: -4,
              transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
            }}
            style={{ top: pos.top, left: pos.left }}
            className="fixed z-50 max-h-[360px] w-60 origin-left overflow-y-auto rounded-xl border border-borda bg-superficie p-1.5 shadow-xl"
          >
            <p className="px-2.5 pt-1 pb-1.5 text-[10px] font-semibold tracking-wider text-suave uppercase">
              {item.rotulo}
            </p>
            {item.filhos!.map((f) => {
              const FIcone = f.icone;
              const eAtivo = ativo(f.caminho, atual);
              return (
                <Link
                  key={f.rotulo}
                  to={f.caminho ?? "/"}
                  onClick={() => setPos(null)}
                  aria-current={eAtivo ? "page" : undefined}
                  className={cn(
                    "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors hover:bg-superficie-2",
                    eAtivo
                      ? "bg-superficie-2 font-medium text-texto"
                      : "text-suave hover:text-texto",
                  )}
                >
                  {FIcone && (
                    <FIcone
                      size={15}
                      className={cn(eAtivo && "text-marca-400")}
                    />
                  )}
                  <span className="truncate">{f.rotulo}</span>
                </Link>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Logo() {
  return (
    <Link to="/" aria-label="ShoulderDesk, início">
      <motion.span
        className="inline-flex"
        whileHover={{ scale: 1.04 }}
        transition={MOLA_VIVA}
      >
        <LogoMarca animacao="entrada" />
      </motion.span>
    </Link>
  );
}

function ConteudoMenu({
  aoNavegar,
  aoRecolher,
}: {
  aoNavegar: () => void;
  /** só no menu fixo: botão de recolher/expandir */
  aoRecolher?: () => void;
}) {
  const recolhido = useContext(Recolhido);
  const { usuario, ehOperador, modo } = useUsuario();
  const { pathname } = useLocation();
  const aprovacoes = useAprovacoesPendentes();
  const pendentes = aprovacoes.data?.pendentes ?? 0;
  const base =
    usuario?.perfil === "A"
      ? MENU_ADMIN
      : ehOperador
        ? MENU_OPERADOR
        : MENU_SOLICITANTE;
  // o solicitante só vê "Aprovações" quando alguém pediu a aprovação dele (ex.: gerente de loja)
  const menu = base.filter(
    (i) =>
      ehOperador ||
      i.contador !== "aprovacoes" ||
      pendentes > 0 ||
      pathname === i.caminho,
  );

  return (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "flex h-16 items-center",
          recolhido ? "justify-center" : "px-5",
        )}
      >
        {recolhido ? (
          <Link to="/" aria-label="ShoulderDesk, início" title="Início">
            <MarcaLogo className="size-9" />
          </Link>
        ) : (
          <Logo />
        )}
      </div>
      {recolhido ? (
        <span className="mx-auto mt-2 mb-2 h-px w-8 bg-borda" aria-hidden />
      ) : (
        <p className="px-6 pt-2 pb-2 text-[11px] font-medium tracking-wider text-suave/70 uppercase">
          Menu
        </p>
      )}
      {/* data-lenis-prevent: o menu rola sozinho, sem a rolagem suave da página */}
      <nav
        data-lenis-prevent
        className={cn(
          "flex-1 overflow-y-auto pb-4",
          recolhido ? "px-2.5" : "px-3",
        )}
        aria-label="Principal"
      >
        <div className="flex flex-col gap-0.5">
          {menu.map((item) =>
            item.filhos ? (
              <GrupoMenu
                key={item.rotulo}
                item={item}
                atual={pathname}
                aoNavegar={aoNavegar}
              />
            ) : (
              <LinkMenu
                key={item.rotulo}
                item={item}
                atual={pathname}
                aoNavegar={aoNavegar}
                contador={
                  item.contador === "aprovacoes" ? pendentes : undefined
                }
              />
            ),
          )}
        </div>
      </nav>
      {modo === "dev" && !recolhido && (
        <div className="m-3 rounded-xl border border-dashed border-borda-forte p-3 text-xs text-suave">
          <Selo cor="amarelo" ponto>
            demonstração
          </Selo>
          <p className="mt-2 leading-relaxed">
            Usuários de teste. Troque de perfil no menu do seu nome, no topo.
          </p>
        </div>
      )}
      {aoRecolher && (
        <div className={cn("border-t border-borda p-3", recolhido && "px-2")}>
          <button
            type="button"
            onClick={aoRecolher}
            title={recolhido ? "Expandir o menu" : "Recolher o menu"}
            aria-label={recolhido ? "Expandir o menu" : "Recolher o menu"}
            className={cn(
              "flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-sm text-suave transition-colors hover:bg-superficie-2 hover:text-texto",
              recolhido && "justify-center px-0",
            )}
          >
            {recolhido ? (
              <IconLayoutSidebarLeftExpand size={18} stroke={1.7} />
            ) : (
              <>
                <IconLayoutSidebarLeftCollapse size={18} stroke={1.7} />
                Recolher menu
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- topo ---------- */

function BotaoTema() {
  const { tema, alternar } = useTema();
  return (
    <BotaoIcone
      rotulo={tema === "escuro" ? "Usar tema claro" : "Usar tema escuro"}
      onClick={alternar}
    >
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
      gsap.to("[data-luz='1']", {
        xPercent: 12,
        yPercent: 8,
        duration: 14,
        ease: "sine.inOut",
        repeat: -1,
        yoyo: true,
      });
      gsap.to("[data-luz='2']", {
        xPercent: -10,
        yPercent: 12,
        duration: 18,
        ease: "sine.inOut",
        repeat: -1,
        yoyo: true,
      });
    },
    { scope: raiz },
  );
  return (
    <div
      ref={raiz}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div
        data-luz="1"
        className="absolute -top-40 left-1/4 size-[560px] rounded-full bg-brilho blur-[120px]"
      />
      <div
        data-luz="2"
        className="absolute top-1/3 -right-40 size-[480px] rounded-full bg-fuchsia-500/[0.06] blur-[120px]"
      />
      {/* grade sutil que some nas bordas */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,var(--borda)_1px,transparent_1px),linear-gradient(to_bottom,var(--borda)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_top,black_10%,transparent_60%)] bg-[size:48px_48px] opacity-60" />
    </div>
  );
}

/* ---------- layout ---------- */

/** Endereços que são estados da mesma página (ex.: modal aberto) não trocam de página. */
const chaveDaPagina = (caminho: string) => caminho.replace(/\/novo$/, "");

/** Mostra se a atualização em tempo real está ligada. */
function AoVivo({ estado }: { estado: EstadoTempoReal }) {
  const vivo = estado === "ao-vivo";
  return (
    <span
      title={
        vivo
          ? "Atualização em tempo real ligada: chamados e avisos aparecem na hora."
          : "Reconectando… enquanto isso a tela se atualiza a cada meio minuto."
      }
      className="mr-1 hidden items-center gap-1.5 rounded-full border border-borda px-2.5 py-1 text-[11px] font-medium text-suave sm:inline-flex"
    >
      <span className="relative flex size-2">
        {vivo && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" />
        )}
        <span
          className={cn(
            "relative inline-flex size-2 rounded-full",
            vivo ? "bg-emerald-500" : "bg-amber-500",
          )}
        />
      </span>
      {vivo ? "Ao vivo" : "Reconectando"}
    </span>
  );
}

export function AppLayout() {
  const { usuario } = useUsuario();
  const tempoReal = useTempoReal(usuario?.id);
  const [gaveta, setGaveta] = useState(false);
  const [recolhido, setRecolhido] = useState(
    () => localStorage.getItem(CHAVE_RECOLHIDO) === "1",
  );
  function alternarMenu() {
    setRecolhido((r) => {
      localStorage.setItem(CHAVE_RECOLHIDO, r ? "0" : "1");
      return !r;
    });
  }
  const [rolou, setRolou] = useState(false);
  const { pathname: caminho } = useLocation();
  const pathname = chaveDaPagina(caminho);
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
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden border-r border-borda bg-superficie/60 backdrop-blur-xl transition-[width] duration-300 ease-saida lg:block",
          recolhido ? "w-[72px]" : "w-64",
        )}
      >
        <Recolhido.Provider value={recolhido}>
          <LayoutGroup id="menu-fixo">
            <ConteudoMenu aoNavegar={() => {}} aoRecolher={alternarMenu} />
          </LayoutGroup>
        </Recolhido.Provider>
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
              exit={{
                x: "-100%",
                transition: { duration: DURACAO.base, ease: EASE_ENTRADA },
              }}
            >
              <BotaoIcone
                rotulo="Fechar menu"
                onClick={() => setGaveta(false)}
                className="absolute top-3.5 right-3"
              >
                <IconX size={18} />
              </BotaoIcone>
              <LayoutGroup id="menu-gaveta">
                <ConteudoMenu aoNavegar={() => setGaveta(false)} />
              </LayoutGroup>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div
        className={cn(
          "transition-[padding] duration-300 ease-saida",
          recolhido ? "lg:pl-[72px]" : "lg:pl-64",
        )}
      >
        <header
          className={cn(
            "sticky top-0 z-20 flex h-16 items-center gap-3 px-4 transition-[background-color,box-shadow,border-color] duration-300 sm:px-8",
            "border-b",
            rolou
              ? "border-borda bg-fundo/70 shadow-sm shadow-black/5 backdrop-blur-xl"
              : "border-transparent",
          )}
        >
          <BotaoIcone
            rotulo="Abrir menu"
            onClick={() => setGaveta(true)}
            className="lg:hidden"
          >
            <IconMenu2 size={20} />
          </BotaoIcone>
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <AoVivo estado={tempoReal} />
            <Sino />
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
              animate={{
                opacity: 1,
                y: 0,
                filter: "blur(0px)",
                transition: { duration: DURACAO.entrada, ease: EASE_SAIDA },
              }}
              exit={{
                opacity: 0,
                y: -6,
                filter: "blur(2px)",
                transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
              }}
            >
              {outlet}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
