import {
  IconCalendarEvent,
  IconChecklist,
  IconHome,
  IconFolders,
  IconLayoutDashboard,
  IconList,
  IconMessage2,
  IconShieldLock,
  IconTicket,
  type Icon,
} from "@tabler/icons-react";

import { CADASTROS_SIMPLES } from "@/pages/cadastros/config";

export interface ItemMenu {
  rotulo: string;
  caminho?: string;
  icone?: Icon;
  filhos?: ItemMenu[];
  /** Mostra quantas aprovações esperam a pessoa (e, para o solicitante, só aparece se houver). */
  contador?: "aprovacoes";
}

export const APROVACOES: ItemMenu = {
  rotulo: "Aprovações",
  caminho: "/aprovacoes",
  icone: IconChecklist,
  contador: "aprovacoes",
};

const DASHBOARD: ItemMenu = { rotulo: "Dashboard", caminho: "/dashboard", icone: IconLayoutDashboard };

export const MENU_OPERADOR: ItemMenu[] = [
  { rotulo: "Início", caminho: "/", icone: IconHome },
  {
    rotulo: "Chamados",
    icone: IconTicket,
    filhos: [
      { rotulo: "Lista de chamados", caminho: "/chamados", icone: IconList },
      { rotulo: "Minhas frases prontas", caminho: "/frases-prontas", icone: IconMessage2 },
      { rotulo: "Agenda", caminho: "/agenda", icone: IconCalendarEvent },
    ],
  },
  APROVACOES,
  {
    rotulo: "Cadastros",
    icone: IconFolders,
    filhos: [
      ...Object.entries(CADASTROS_SIMPLES).map(([recurso, c]) => ({
        rotulo: c.titulo,
        caminho: `/cadastros/${recurso}`,
      })),
      // telas com campos próprios
      { rotulo: "Setores", caminho: "/cadastros/setores" },
      { rotulo: "Grupos (áreas)", caminho: "/cadastros/grupos" },
      { rotulo: "Sub-categorias", caminho: "/cadastros/sub-categorias" },
      { rotulo: "Status", caminho: "/cadastros/status" },
      { rotulo: "Unidades", caminho: "/cadastros/unidades" },
      { rotulo: "Auto-categorias", caminho: "/cadastros/auto-categorias" },
      { rotulo: "Campos extras", caminho: "/cadastros/campos-extras" },
      { rotulo: "SLA (prazos e expediente)", caminho: "/cadastros/sla" },
    ].sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR")),
  },
  DASHBOARD,
];

/** Só o administrador vê (e altera) os acessos. */
export const MENU_ADMIN: ItemMenu[] = [
  ...MENU_OPERADOR.filter((i) => i !== DASHBOARD),
  { rotulo: "Acessos", caminho: "/acessos", icone: IconShieldLock },
  DASHBOARD,
];

export const MENU_SOLICITANTE: ItemMenu[] = [
  { rotulo: "Início", caminho: "/", icone: IconHome },
  { rotulo: "Meus chamados", caminho: "/chamados", icone: IconList },
  APROVACOES,
];
