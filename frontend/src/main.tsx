import "@/index.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactLenis } from "lenis/react";
import { MotionConfig } from "motion/react";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "@/App";
import { PortaoLogin } from "@/auth/PortaoLogin";
import { UsuarioProvider } from "@/auth/UsuarioContexto";
import { AvisosProvider } from "@/ui/Avisos";
import { prefereMenosMovimento } from "@/ui/movimento";
import { TemaProvider } from "@/ui/Tema";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, retry: 1 },
  },
});

/** Rolagem suave (Lenis) — desligada para quem pede menos movimento no sistema. */
function RolagemSuave({ children }: { children: ReactNode }) {
  if (prefereMenosMovimento()) return children;
  return (
    <ReactLenis root options={{ lerp: 0.12, smoothWheel: true }}>
      {children}
    </ReactLenis>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* reducedMotion="user": o Motion respeita a preferência do sistema operacional */}
    <MotionConfig reducedMotion="user">
      <TemaProvider>
        <RolagemSuave>
          <QueryClientProvider client={queryClient}>
            <AvisosProvider>
              <PortaoLogin>
                <UsuarioProvider>
                  <App />
                </UsuarioProvider>
              </PortaoLogin>
            </AvisosProvider>
          </QueryClientProvider>
        </RolagemSuave>
      </TemaProvider>
    </MotionConfig>
  </StrictMode>,
);
