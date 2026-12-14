import {
  IconCalendarEvent,
  IconFolders,
  IconLayoutDashboard,
  IconList,
  IconPlus,
  IconTicket,
  type Icon,
} from "@tabler/icons-react";

import { CADASTROS_SIMPLES } from "@/pages/cadastros/config";

export interface ItemMenu {
  rotulo: string;
  caminho?: string;
  icone?: Icon;
  filhos?: ItemMenu[];
}

export const MENU_OPERADOR: ItemMenu[] = [
  { rotulo: "Dashboard", caminho: "/", icone: IconLayoutDashboard },
  {
    rotulo: "Chamados",
    icone: IconTicket,
    filhos: [
      { rotulo: "Lista de chamados", caminho: "/chamados", icone: IconList },
      { rotulo: "Abrir chamado", caminho: "/chamados/novo", icone: IconPlus },
      { rotulo: "Agenda", caminho: "/agenda", icone: IconCalendarEvent },
    ],
  },
  {
    rotulo: "Cadastros",
    icone: IconFolders,
    filhos: [
      ...Object.entries(CADASTROS_SIMPLES).map(([recurso, c]) => ({
        rotulo: c.titulo,
        caminho: `/cadastros/${recurso}`,
      })),
      // telas com campos próprios (partes seguintes)
      { rotulo: "Sub-categorias", caminho: "/cadastros/sub-categorias" },
      { rotulo: "Status", caminho: "/cadastros/status" },
      { rotulo: "Frases prontas", caminho: "/cadastros/frases-prontas" },
      { rotulo: "Unidades", caminho: "/cadastros/unidades" },
      { rotulo: "Auto-categorias", caminho: "/cadastros/auto-categorias" },
    ].sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR")),
  },
];

export const MENU_SOLICITANTE: ItemMenu[] = [
  { rotulo: "Meus chamados", caminho: "/chamados", icone: IconList },
  { rotulo: "Abrir chamado", caminho: "/chamados/novo", icone: IconPlus },
];
