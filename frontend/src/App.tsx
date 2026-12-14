import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";

import { useUsuario } from "@/auth/UsuarioContexto";
import { Carregando, ErroCarregar } from "@/components/Pagina";
import { AppLayout } from "@/layout/AppLayout";
import { CadastroSimples } from "@/pages/cadastros/CadastroSimples";
import { ListaChamados } from "@/pages/chamados/ListaChamados";
import { NovoChamado } from "@/pages/chamados/NovoChamado";
import { TelaChamado } from "@/pages/chamados/TelaChamado";
import { Dashboard } from "@/pages/Dashboard";
import { EmConstrucao, NaoEncontrado, SemPermissao } from "@/pages/EmConstrucao";

/** Telas só de operador: o solicitante vê um aviso. (A API também bloqueia.) */
function SoOperador({ children }: { children: ReactNode }) {
  const { ehOperador } = useUsuario();
  return ehOperador ? children : <SemPermissao />;
}

function Inicio() {
  const { ehOperador } = useUsuario();
  return ehOperador ? <Dashboard /> : <Navigate to="/chamados" replace />;
}

export function App() {
  const { carregando, erro } = useUsuario();

  if (carregando) return <Carregando telaCheia />;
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

          {/* Chamados */}
          <Route path="chamados" element={<ListaChamados />} />
          <Route path="chamados/novo" element={<NovoChamado />} />
          <Route path="chamados/:id" element={<TelaChamado />} />
          <Route path="agenda" element={<SoOperador><EmConstrucao titulo="Agenda" parte="parte 12" /></SoOperador>} />

          {/* Cadastros com campos próprios */}
          {["sub-categorias", "status", "frases-prontas", "unidades", "auto-categorias"].map((r) => (
            <Route
              key={r}
              path={`cadastros/${r}`}
              element={<SoOperador><EmConstrucao titulo="Cadastro" parte="parte 9" /></SoOperador>}
            />
          ))}
          {/* Cadastros simples: uma tela para todos */}
          <Route path="cadastros/:recurso" element={<SoOperador><CadastroSimples /></SoOperador>} />

          <Route path="*" element={<NaoEncontrado />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
