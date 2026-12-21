import type { ReactNode } from "react";
import { BrowserRouter, Route, Routes } from "react-router";

import { ErroApi } from "@/api/client";
import { useUsuario } from "@/auth/UsuarioContexto";
import { SemAcesso } from "@/auth/SemAcesso";
import { Carregando, ErroCarregar } from "@/components/Pagina";
import { AppLayout } from "@/layout/AppLayout";
import { CadastroSimples } from "@/pages/cadastros/CadastroSimples";
import { ConfigSla } from "@/pages/cadastros/ConfigSla";
import {
  AutoCategorias,
  CamposExtras,
  FrasesProntas,
  StatusCadastro,
  SubCategorias,
  Setores,
  Grupos,
  Tags,
  Unidades,
} from "@/pages/cadastros/CadastrosEspeciais";
import { Auditoria } from "@/pages/admin/Auditoria";
import { TarefasAgendadas } from "@/pages/admin/TarefasAgendadas";
import { Webhooks } from "@/pages/admin/Webhooks";
import { ListaChamados } from "@/pages/chamados/ListaChamados";
import { TelaChamado } from "@/pages/chamados/TelaChamado";
import { Acessos } from "@/pages/Acessos";
import { Agenda } from "@/pages/Agenda";
import { Aprovacoes } from "@/pages/Aprovacoes";
import { Dashboard } from "@/pages/Dashboard";
import { Inicio } from "@/pages/Inicio";
import { TokensApi } from "@/pages/TokensApi";
import { NaoEncontrado, SemPermissao } from "@/pages/EmConstrucao";

/** Telas só de operador: o solicitante vê um aviso. (A API também bloqueia.) */
function SoOperador({ children }: { children: ReactNode }) {
  const { ehOperador } = useUsuario();
  return ehOperador ? children : <SemPermissao />;
}

/** Telas só de administrador (a API também bloqueia). */
function SoAdmin({ children }: { children: ReactNode }) {
  const { usuario } = useUsuario();
  return usuario?.perfil === "A" ? children : <SemPermissao para="administradores" />;
}

const TELAS_ADMIN = {
  "tarefas-agendadas": TarefasAgendadas,
  webhooks: Webhooks,
  auditoria: Auditoria,
};

const CADASTROS_ESPECIAIS = {
  setores: Setores,
  grupos: Grupos,
  "sub-categorias": SubCategorias,
  status: StatusCadastro,
  unidades: Unidades,
  "campos-extras": CamposExtras,
  "auto-categorias": AutoCategorias,
  sla: ConfigSla,
  tags: Tags,
};

export function App() {
  const { carregando, erro, modo, sair } = useUsuario();

  if (carregando) return <Carregando telaCheia />;
  // entrou no Okta, mas o e-mail não está liberado (ou está bloqueado) em Acessos
  if (erro instanceof ErroApi && erro.status === 403 && modo === "okta")
    return <SemAcesso mensagem={erro.message} aoSair={sair} />;
  if (erro)
    return (
      <div className="flex h-dvh items-center justify-center p-4">
        <div className="w-full max-w-md">
          <ErroCarregar erro={erro} />
        </div>
      </div>
    );

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Inicio />} />
          <Route
            path="frases-prontas"
            element={
              <SoOperador>
                <FrasesProntas />
              </SoOperador>
            }
          />
          <Route
            path="dashboard"
            element={
              <SoOperador>
                <Dashboard />
              </SoOperador>
            }
          />
          <Route
            path="acessos"
            element={
              <SoOperador>
                <Acessos />
              </SoOperador>
            }
          />

          {/* Chamados */}
          {/* "novo" é o modal de criação aberto sobre a lista: a mesma página, sem remontar */}
          <Route path="chamados" element={<ListaChamados />}>
            <Route path="novo" element={null} />
          </Route>
          <Route path="chamados/:id" element={<TelaChamado />} />
          <Route path="aprovacoes" element={<Aprovacoes />} />
          <Route
            path="tokens"
            element={
              <SoAdmin>
                <TokensApi />
              </SoAdmin>
            }
          />

          {/* Administração */}
          {Object.entries(TELAS_ADMIN).map(([r, Tela]) => (
            <Route
              key={r}
              path={`admin/${r}`}
              element={
                <SoAdmin>
                  <Tela />
                </SoAdmin>
              }
            />
          ))}
          <Route
            path="agenda"
            element={
              <SoOperador>
                <Agenda />
              </SoOperador>
            }
          />

          {/* Cadastros com campos próprios */}
          {Object.entries(CADASTROS_ESPECIAIS).map(([r, Tela]) => (
            <Route
              key={r}
              path={`cadastros/${r}`}
              element={
                <SoOperador>
                  <Tela />
                </SoOperador>
              }
            />
          ))}
          {/* Cadastros simples: uma tela para todos */}
          <Route
            path="cadastros/:recurso"
            element={
              <SoOperador>
                <CadastroSimples />
              </SoOperador>
            }
          />

          <Route path="*" element={<NaoEncontrado />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
