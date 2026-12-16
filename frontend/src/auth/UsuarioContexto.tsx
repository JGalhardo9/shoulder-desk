/**
 * Usuário atual. No Okta, quem é vem do token (e-mail cadastrado em Acessos).
 * No modo dev, o seletor no topo troca entre os usuários de teste da carga inicial.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useState, type ReactNode } from "react";

import { api, definirUsuarioId, usuarioIdAtual } from "@/api/client";
import { modoLogin, sair } from "@/auth/login";
import type { Usuario } from "@/api/tipos";

export const USUARIOS_TESTE = [
  { id: "1", rotulo: "Admin Teste" },
  { id: "2", rotulo: "Operador Teste" },
  { id: "3", rotulo: "Loja Teste 01" },
];

/** Nome atual de cada usuário da demonstração (como está em Acessos); sem resposta, usa o nome padrão. */
export function useNomesTeste(): (id: string, padrao: string) => string {
  const { data } = useQuery({
    queryKey: ["perfis-teste"],
    queryFn: () => api<{ id: number; nome: string }[]>("/auth/perfis-teste"),
    enabled: modoLogin() === "dev",
    staleTime: 30_000,
  });
  return (id, padrao) => data?.find((u) => String(u.id) === id)?.nome ?? padrao;
}

interface ValorContexto {
  usuario: Usuario | undefined;
  carregando: boolean;
  erro: Error | null;
  ehOperador: boolean;
  /** "okta" em produção; "dev" com usuários de teste */
  modo: "dev" | "okta";
  trocarUsuario: (id: string) => void;
  sair: () => void;
}

const Contexto = createContext<ValorContexto | null>(null);

export function UsuarioProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState(usuarioIdAtual);
  const queryClient = useQueryClient();

  const consulta = useQuery({
    queryKey: ["usuario-atual", id],
    queryFn: () => api<Usuario>("/usuarios/eu"),
    retry: false, // 401/403 não melhoram tentando de novo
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
        modo: modoLogin(),
        trocarUsuario,
        sair: () => {
          queryClient.clear();
          void sair();
        },
      }}
    >
      {children}
    </Contexto.Provider>
  );
}

export function useUsuario(): ValorContexto {
  const valor = useContext(Contexto);
  if (!valor)
    throw new Error("useUsuario precisa estar dentro de <UsuarioProvider>.");
  return valor;
}
