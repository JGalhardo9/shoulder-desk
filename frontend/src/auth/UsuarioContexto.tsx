/**
 * Usuário atual — PROVISÓRIO até o login com Google Workspace (parte 11).
 * O seletor no topo troca entre os usuários de teste da carga inicial.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useState, type ReactNode } from "react";

import { api, definirUsuarioId, usuarioIdAtual } from "@/api/client";
import type { Usuario } from "@/api/tipos";

export const USUARIOS_TESTE = [
  { id: "1", rotulo: "Admin Teste" },
  { id: "2", rotulo: "Operador Teste" },
  { id: "3", rotulo: "Loja Teste 01" },
];

interface ValorContexto {
  usuario: Usuario | undefined;
  carregando: boolean;
  erro: Error | null;
  ehOperador: boolean;
  trocarUsuario: (id: string) => void;
}

const Contexto = createContext<ValorContexto | null>(null);

export function UsuarioProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState(usuarioIdAtual);
  const queryClient = useQueryClient();

  const consulta = useQuery({
    queryKey: ["usuario-atual", id],
    queryFn: () => api<Usuario>("/usuarios/eu"),
  });

  function trocarUsuario(novo: string) {
    definirUsuarioId(novo);
    queryClient.clear(); // dados de outro usuário não podem aparecer para este
    setId(novo);
  }

  const usuario = consulta.data;
  return (
    <Contexto.Provider
      value={{
        usuario,
        carregando: consulta.isPending,
        erro: consulta.error,
        ehOperador: usuario?.perfil === "O" || usuario?.perfil === "A",
        trocarUsuario,
      }}
    >
      {children}
    </Contexto.Provider>
  );
}

export function useUsuario(): ValorContexto {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useUsuario precisa estar dentro de <UsuarioProvider>.");
  return valor;
}
