/**
 * Tokens de API pessoais: cada pessoa cria, vê e revoga os seus. O token completo aparece
 * uma única vez, na criação (o banco guarda só o hash).
 */
import { IconKey, IconPlus, IconTrash } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useState, type FormEvent } from "react";

import { api } from "@/api/client";
import type { TokenApi, TokenCriado } from "@/api/tipos";
import { Confirmar } from "@/components/Confirmar";
import { ErroFormulario, EsqueletoLista, ListaVazia } from "@/components/Estados";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { SegredoUmaVez } from "@/components/SegredoUmaVez";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { Selo } from "@/ui/Controles";
import { formatarDataHora, tempoRelativo } from "@/ui/formato";
import { Modal } from "@/ui/Modal";
import { DURACAO, EASE_SAIDA } from "@/ui/movimento";
import { Selecao } from "@/ui/Selecao";

const NOME_ESCOPO: Record<string, string> = {
  "chamados:ler": "Ler chamados",
  "chamados:escrever": "Abrir e responder chamados",
  "notificacoes:ler": "Ler avisos",
  "notificacoes:escrever": "Marcar avisos como lidos",
  "cadastros:ler": "Ler cadastros",
  "cadastros:escrever": "Alterar cadastros",
  "indicadores:ler": "Ler indicadores",
};

const VALIDADES = [
  { valor: "30", rotulo: "30 dias" },
  { valor: "90", rotulo: "90 dias" },
  { valor: "180", rotulo: "180 dias" },
  { valor: "365", rotulo: "1 ano" },
  { valor: "", rotulo: "Não expira" },
];

function situacao(t: TokenApi): { texto: string; cor: "verde" | "cinza" | "amarelo" } {
  if (t.revogado_em) return { texto: "Revogado", cor: "cinza" };
  if (t.expira_em && new Date(t.expira_em).getTime() < Date.now()) return { texto: "Expirado", cor: "amarelo" };
  return { texto: "Ativo", cor: "verde" };
}

export function TokensApi() {
  const queryClient = useQueryClient();
  const avisar = useAvisos();
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [escopos, setEscopos] = useState<string[]>([]);
  const [validade, setValidade] = useState("90");
  const [novo, setNovo] = useState<string | null>(null);
  const [revogando, setRevogando] = useState<TokenApi | null>(null);

  const tokens = useQuery({ queryKey: ["tokens"], queryFn: () => api<TokenApi[]>("/tokens") });
  const permitidos = useQuery({ queryKey: ["tokens", "escopos"], queryFn: () => api<string[]>("/tokens/escopos"), staleTime: Infinity });

  const criar = useMutation({
    mutationFn: () =>
      api<TokenCriado>("/tokens", {
        metodo: "POST",
        corpo: { nome: nome.trim(), escopos, dias_validade: validade ? Number(validade) : null },
      }),
    onSuccess: (t) => {
      setCriando(false);
      setNovo(t.token);
      queryClient.invalidateQueries({ queryKey: ["tokens"] });
    },
  });

  const revogar = useMutation({
    mutationFn: (t: TokenApi) => api(`/tokens/${t.id}`, { metodo: "DELETE" }),
    onSuccess: (_r, t) => {
      setRevogando(null);
      avisar({ tipo: "info", mensagem: `Token “${t.nome}” revogado. Quem usava não entra mais.` });
    },
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível revogar", mensagem: erro.message }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["tokens"] }),
  });

  function abrir() {
    setNome("");
    setEscopos(permitidos.data?.filter((e) => e.endsWith(":ler")) ?? []);
    setValidade("90");
    criar.reset();
    setCriando(true);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!criar.isPending) criar.mutate();
  }

  const alternar = (e: string) => setEscopos((l) => (l.includes(e) ? l.filter((x) => x !== e) : [...l, e]));
  const lista = tokens.data ?? [];
  const valido = nome.trim().length > 0 && escopos.length > 0;

  return (
    <Pagina
      titulo="Tokens de API"
      descricao="Para integrar outro sistema ou um script com o ShoulderDesk em seu nome. Cada token só faz o que os escopos dele permitem."
      acoes={
        <Botao icone={<IconPlus size={16} />} onClick={abrir} disabled={!permitidos.data}>
          Novo token
        </Botao>
      }
    >
      <Bloco>
        {tokens.error ? (
          <ErroCarregar erro={tokens.error} />
        ) : (
          <Cartao className="overflow-x-auto">
            {tokens.isPending ? (
              <EsqueletoLista />
            ) : lista.length === 0 ? (
              <ListaVazia
                icone={IconKey}
                titulo="Você ainda não tem tokens"
                texto="Crie um token para que outro sistema use a API com o seu acesso."
              />
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-borda text-left text-xs text-suave">
                    <th className="px-5 py-3 font-medium">Token</th>
                    <th className="px-5 py-3 font-medium">Escopos</th>
                    <th className="hidden px-5 py-3 font-medium md:table-cell">Último uso</th>
                    <th className="hidden px-5 py-3 font-medium md:table-cell">Expira</th>
                    <th className="px-5 py-3 text-right font-medium">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((t, i) => {
                    const s = situacao(t);
                    return (
                      <motion.tr
                        key={t.id}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0, transition: { duration: DURACAO.entrada, ease: EASE_SAIDA, delay: Math.min(i, 10) * 0.03 } }}
                        className="group border-b border-borda last:border-0 hover:bg-superficie-2/60"
                      >
                        <td className="px-5 py-3">
                          <span className={cn("block font-medium", s.texto !== "Ativo" && "text-suave")}>{t.nome}</span>
                          <span className="block font-mono text-xs text-suave">{t.prefixo}…</span>
                          <span className="block text-xs text-suave" title={formatarDataHora(t.criado_em)}>
                            criado {tempoRelativo(t.criado_em)}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <span className="flex flex-wrap gap-1">
                            {t.escopos.map((e) => (
                              <span key={e} className="rounded-md bg-superficie-2 px-1.5 py-0.5 text-xs" title={e}>
                                {NOME_ESCOPO[e] ?? e}
                              </span>
                            ))}
                          </span>
                        </td>
                        <td className="hidden px-5 py-3 text-suave md:table-cell">
                          {t.ultimo_uso_em ? <span title={formatarDataHora(t.ultimo_uso_em)}>{tempoRelativo(t.ultimo_uso_em)}</span> : "Nunca usado"}
                        </td>
                        <td className="hidden px-5 py-3 text-suave md:table-cell">{t.expira_em ? formatarDataHora(t.expira_em) : "Não expira"}</td>
                        <td className="px-5 py-2">
                          <div className="flex items-center justify-end gap-2">
                            <Selo cor={s.cor} ponto>
                              {s.texto}
                            </Selo>
                            {!t.revogado_em && (
                              <BotaoIcone
                                rotulo={`Revogar ${t.nome}`}
                                onClick={() => setRevogando(t)}
                                className="size-8 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                              >
                                <IconTrash size={16} />
                              </BotaoIcone>
                            )}
                          </div>
                        </td>
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Cartao>
        )}
      </Bloco>

      <Modal aberto={criando} aoFechar={() => setCriando(false)} titulo="Novo token de API" largura="lg">
        <form onSubmit={enviar} className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo
              rotulo="Nome (para você reconhecer)"
              value={nome}
              onChange={(e) => setNome(e.currentTarget.value)}
              required
              maxLength={100}
              placeholder="Ex.: Planilha de indicadores"
              data-autofocus
            />
            <Selecao rotulo="Validade" value={validade} onChange={(e) => setValidade(e.currentTarget.value)} opcoes={VALIDADES} />
          </div>
          <fieldset>
            <legend className="mb-2 text-xs font-medium text-suave">
              O que o token pode fazer <span className="text-marca-400">*</span>
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(permitidos.data ?? []).map((e) => (
                <label
                  key={e}
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition-colors",
                    escopos.includes(e) ? "border-marca-500/70 bg-marca-500/8" : "border-borda hover:border-borda-forte",
                  )}
                >
                  <input type="checkbox" checked={escopos.includes(e)} onChange={() => alternar(e)} className="accent-marca-500" />
                  <span>
                    <span className="block">{NOME_ESCOPO[e] ?? e}</span>
                    <span className="block font-mono text-[11px] text-suave">{e}</span>
                  </span>
                </label>
              ))}
            </div>
            {escopos.length === 0 && <p className="mt-2 text-xs text-rose-500">Escolha ao menos um escopo.</p>}
          </fieldset>
          <ErroFormulario mensagem={criar.error?.message} />
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="fantasma" onClick={() => setCriando(false)}>
              Cancelar
            </Botao>
            <Botao type="submit" carregando={criar.isPending} disabled={!valido}>
              Criar token
            </Botao>
          </div>
        </form>
      </Modal>

      <SegredoUmaVez
        titulo="Token criado"
        segredo={novo}
        explicacao="Copie e guarde num lugar seguro: depois de fechar esta janela, não dá para ver o token de novo. Se perder, revogue e crie outro."
        aoFechar={() => setNovo(null)}
      />

      <Confirmar
        aberto={revogando !== null}
        titulo="Revogar token?"
        rotuloAcao="Revogar"
        icone={<IconTrash size={15} />}
        carregando={revogar.isPending}
        aoConfirmar={() => revogando && !revogar.isPending && revogar.mutate(revogando)}
        aoFechar={() => setRevogando(null)}
      >
        <p>
          <strong className="font-medium">“{revogando?.nome}”</strong> para de funcionar na hora.
        </p>
        <p className="mt-2 text-suave">Sistemas que usam este token vão receber acesso negado. Não dá para desfazer.</p>
      </Confirmar>
    </Pagina>
  );
}
