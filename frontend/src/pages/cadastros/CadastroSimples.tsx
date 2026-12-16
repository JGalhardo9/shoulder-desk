import {
  IconFolderOff,
  IconPencil,
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router";

import { api } from "@/api/client";
import type { Cadastro } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { NaoEncontrado } from "@/pages/EmConstrucao";
import { CADASTROS_SIMPLES } from "@/pages/cadastros/config";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { Interruptor, Segmentado, Selo } from "@/ui/Controles";
import { useValorAtrasado } from "@/ui/hooks";
import { Modal } from "@/ui/Modal";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA, MOLA_VIVA } from "@/ui/movimento";

type FiltroAtivo = "true" | "false" | "todos";

export function CadastroSimples() {
  const { recurso = "" } = useParams();
  const config = CADASTROS_SIMPLES[recurso];
  // key: ao trocar de cadastro no menu, a tela começa do zero
  return config ? (
    <TelaCadastro key={recurso} recurso={recurso} {...config} />
  ) : (
    <NaoEncontrado />
  );
}

function EsqueletoLinhas() {
  return (
    <div
      className="flex flex-col gap-3 p-5"
      aria-busy="true"
      aria-label="Carregando"
    >
      {[72, 55, 64, 48, 60].map((w, i) => (
        <div key={i} className="flex items-center gap-4">
          <div className="esqueleto h-4" style={{ width: `${w}%` }} />
          <div className="esqueleto ml-auto h-5 w-14 rounded-full" />
          <div className="esqueleto h-6 w-20" />
        </div>
      ))}
    </div>
  );
}

function TelaCadastro({
  recurso,
  titulo,
  singular,
}: {
  recurso: string;
  titulo: string;
  singular: string;
}) {
  const queryClient = useQueryClient();
  const avisar = useAvisos();
  const podeAlterar = useUsuario().usuario?.perfil === "A";
  const campoBusca = useRef<HTMLInputElement>(null);
  const [busca, setBusca] = useState("");
  const buscaAtrasada = useValorAtrasado(busca, 300);
  const [filtro, setFiltro] = useState<FiltroAtivo>("true");
  const [editando, setEditando] = useState<Cadastro | null>(null);
  const [nome, setNome] = useState("");
  const [modalAberto, setModalAberto] = useState(false);

  const chave = ["cadastros", recurso];
  const lista = useQuery({
    queryKey: [...chave, filtro, buscaAtrasada],
    queryFn: () =>
      api<Cadastro[]>(`/${recurso}`, {
        params: {
          ativo: filtro === "todos" ? undefined : filtro,
          busca: buscaAtrasada,
        },
      }),
    placeholderData: (anterior) => anterior, // mantém a lista enquanto a busca nova chega
  });

  // atalho: "/" vai para a busca
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA"].includes(alvo.tagName)) {
        e.preventDefault();
        campoBusca.current?.focus();
      }
    }
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);

  const salvar = useMutation({
    mutationFn: (dados: { id?: number; nome?: string; ativo?: boolean }) =>
      dados.id
        ? api<Cadastro>(`/${recurso}/${dados.id}`, {
            metodo: "PATCH",
            corpo: { nome: dados.nome, ativo: dados.ativo },
          })
        : api<Cadastro>(`/${recurso}`, {
            metodo: "POST",
            corpo: { nome: dados.nome },
          }),
    // resposta imediata: o interruptor muda na hora, a API confirma depois
    onMutate: async (dados) => {
      if (!dados.id || dados.ativo === undefined) return;
      await queryClient.cancelQueries({ queryKey: chave });
      const antes = queryClient.getQueriesData<Cadastro[]>({ queryKey: chave });
      queryClient.setQueriesData<Cadastro[]>({ queryKey: chave }, (velho) =>
        velho?.map((c) =>
          c.id === dados.id ? { ...c, ativo: dados.ativo! } : c,
        ),
      );
      return { antes };
    },
    onError: (erro, _dados, contexto) => {
      contexto?.antes.forEach(([k, v]) => queryClient.setQueryData(k, v));
      avisar({
        tipo: "erro",
        titulo: "Não foi possível salvar",
        mensagem: erro.message,
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: chave }),
  });

  const [apagando, setApagando] = useState<Cadastro | null>(null);
  const apagar = useMutation({
    mutationFn: (item: Cadastro) =>
      api(`/${recurso}/${item.id}`, { metodo: "DELETE" }),
    onSuccess: (_r, item) => {
      queryClient.setQueriesData<Cadastro[]>({ queryKey: chave }, (v) =>
        v?.filter((c) => c.id !== item.id),
      );
      avisar({ tipo: "sucesso", mensagem: `“${item.nome}” apagado(a).` });
    },
    onError: (erro) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível apagar",
        mensagem: erro.message,
      }),
    onSettled: () => {
      setApagando(null);
      return Promise.all(
        [chave, ["opcoes"], ["catalogo"]].map((k) =>
          queryClient.invalidateQueries({ queryKey: k }),
        ),
      );
    },
  });

  function abrirModal(item: Cadastro | null) {
    setEditando(item);
    setNome(item?.nome ?? "");
    setModalAberto(true);
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    salvar.mutate(
      { id: editando?.id, nome },
      {
        onSuccess: (item) => {
          setModalAberto(false);
          avisar({ tipo: "sucesso", mensagem: `“${item.nome}” salvo(a).` });
        },
      },
    );
  }

  function alternarAtivo(item: Cadastro, ativo: boolean) {
    salvar.mutate(
      { id: item.id, ativo },
      {
        onSuccess: () =>
          avisar({
            tipo: "info",
            mensagem: `“${item.nome}” ${ativo ? "ativado(a)" : "desativado(a)"}.`,
          }),
      },
    );
  }

  const itens = lista.data ?? [];

  return (
    <Pagina
      titulo={titulo}
      descricao={
        podeAlterar
          ? "Apague o que nunca foi usado. O que já está em chamados, desative: some das listas de escolha e o histórico é mantido."
          : "Consulta. Só administradores podem alterar."
      }
      acoes={
        podeAlterar && (
          <Botao
            icone={<IconPlus size={16} />}
            onClick={() => abrirModal(null)}
          >
            Novo(a) {singular}
          </Botao>
        )
      }
    >
      <Bloco className="flex flex-wrap items-center gap-3">
        <Campo
          ref={campoBusca}
          placeholder="Buscar pelo nome"
          aria-label="Buscar pelo nome"
          icone={<IconSearch size={16} />}
          value={busca}
          onChange={(e) => setBusca(e.currentTarget.value)}
          className="w-full sm:w-72"
          direita={
            <AnimatePresence initial={false} mode="wait">
              {busca ? (
                <motion.button
                  key="limpar"
                  type="button"
                  aria-label="Limpar busca"
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.5, opacity: 0 }}
                  transition={MOLA_VIVA}
                  onClick={() => {
                    setBusca("");
                    campoBusca.current?.focus();
                  }}
                  className="rounded-md p-0.5 text-suave hover:bg-superficie-2 hover:text-texto"
                >
                  <IconX size={14} />
                </motion.button>
              ) : (
                <motion.kbd
                  key="atalho"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="rounded-md border border-borda px-1.5 text-[10px] text-suave"
                >
                  /
                </motion.kbd>
              )}
            </AnimatePresence>
          }
        />
        <Segmentado
          rotulo="Situação"
          valor={filtro}
          aoMudar={setFiltro}
          opcoes={[
            { valor: "true", rotulo: "Ativos" },
            { valor: "false", rotulo: "Inativos" },
            { valor: "todos", rotulo: "Todos" },
          ]}
        />
        {lista.data && (
          <span className="ml-auto text-xs text-suave" aria-live="polite">
            {itens.length} {itens.length === 1 ? "item" : "itens"}
          </span>
        )}
      </Bloco>

      <Bloco>
        {lista.error ? (
          <ErroCarregar erro={lista.error} />
        ) : (
          <Cartao className="overflow-hidden">
            {lista.isPending ? (
              <EsqueletoLinhas />
            ) : itens.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-center gap-3 px-6 py-14 text-center"
              >
                <span className="flex size-12 items-center justify-center rounded-2xl bg-superficie-2 text-suave">
                  <IconFolderOff size={24} />
                </span>
                <div>
                  <p className="font-medium">Nada encontrado</p>
                  <p className="mt-0.5 text-sm text-suave">
                    {busca
                      ? "Tente outra busca ou mude o filtro."
                      : `Nenhum(a) ${singular} nesta situação.`}
                  </p>
                </div>
              </motion.div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-borda text-left text-xs text-suave">
                    <th className="px-5 py-3 font-medium">Nome</th>
                    <th className="w-32 px-5 py-3 font-medium">Situação</th>
                    <th className="w-32 px-5 py-3 text-right font-medium">
                      Ações
                    </th>
                  </tr>
                </thead>
                <tbody
                  className={
                    lista.isPlaceholderData
                      ? "opacity-60 transition-opacity"
                      : "transition-opacity"
                  }
                >
                  <AnimatePresence initial={true}>
                    {itens.map((item, i) => (
                      <motion.tr
                        key={item.id}
                        layout="position"
                        initial={{ opacity: 0, x: -8 }}
                        animate={{
                          opacity: 1,
                          x: 0,
                          transition: {
                            duration: DURACAO.entrada,
                            ease: EASE_SAIDA,
                            delay: Math.min(i, 10) * 0.03,
                          },
                        }}
                        exit={{
                          opacity: 0,
                          x: 12,
                          transition: {
                            duration: DURACAO.base,
                            ease: EASE_ENTRADA,
                          },
                        }}
                        className="group border-b border-borda last:border-0 hover:bg-superficie-2/60"
                      >
                        <td className="px-5 py-3">
                          <span
                            className={
                              item.ativo
                                ? ""
                                : "text-suave line-through decoration-borda-forte"
                            }
                          >
                            {item.nome}
                          </span>
                          <span className="ml-2 text-xs text-suave/60">
                            #{item.id}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <Selo cor={item.ativo ? "verde" : "cinza"} ponto>
                            {item.ativo ? "Ativo" : "Inativo"}
                          </Selo>
                        </td>
                        <td className="px-5 py-2">
                          <div className="flex items-center justify-end gap-2">
                            {podeAlterar && (
                              <>
                                <BotaoIcone
                                  rotulo={`Editar ${item.nome}`}
                                  onClick={() => abrirModal(item)}
                                  className="size-8 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
                                >
                                  <IconPencil size={16} />
                                </BotaoIcone>
                                <BotaoIcone
                                  rotulo={`Apagar ${item.nome}`}
                                  onClick={() => setApagando(item)}
                                  className="size-8 opacity-60 group-hover:opacity-100 hover:bg-red-500/10 hover:text-red-600 focus-visible:opacity-100 dark:hover:text-red-400"
                                >
                                  <IconTrash size={16} />
                                </BotaoIcone>
                                <Interruptor
                                  ligado={item.ativo}
                                  aoMudar={(v) => alternarAtivo(item, v)}
                                  rotulo={
                                    item.ativo
                                      ? `Desativar ${item.nome}`
                                      : `Ativar ${item.nome}`
                                  }
                                />
                              </>
                            )}
                          </div>
                        </td>
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                </tbody>
              </table>
            )}
          </Cartao>
        )}
      </Bloco>

      <Modal
        aberto={apagando !== null}
        aoFechar={() => setApagando(null)}
        titulo={`Apagar ${singular}?`}
        rodape={
          <div className="flex items-center justify-end gap-2">
            <Botao
              type="button"
              variante="fantasma"
              onClick={() => setApagando(null)}
            >
              Cancelar
            </Botao>
            <Botao
              type="button"
              variante="perigo"
              icone={<IconTrash size={15} />}
              carregando={apagar.isPending}
              onClick={() => apagando && apagar.mutate(apagando)}
            >
              Apagar
            </Botao>
          </div>
        }
      >
        <p className="text-sm">
          <strong className="font-medium">“{apagando?.nome}”</strong> será
          apagado(a) de vez.
        </p>
        <p className="mt-2 text-sm text-suave">
          Se já estiver em uso em algum chamado, não dá para apagar: nesse caso,
          desative para tirar das listas.
        </p>
      </Modal>

      <Modal
        aberto={modalAberto}
        aoFechar={() => setModalAberto(false)}
        titulo={editando ? `Editar ${singular}` : `Novo(a) ${singular}`}
      >
        <form onSubmit={enviar} className="flex flex-col gap-5">
          <Campo
            rotulo="Nome"
            value={nome}
            onChange={(e) => setNome(e.currentTarget.value)}
            required
            maxLength={100}
            data-autofocus
          />
          <div className="flex justify-end gap-2">
            <Botao
              type="button"
              variante="fantasma"
              onClick={() => setModalAberto(false)}
            >
              Cancelar
            </Botao>
            <Botao
              type="submit"
              carregando={salvar.isPending}
              disabled={!nome.trim()}
            >
              Salvar
            </Botao>
          </div>
        </form>
      </Modal>
    </Pagina>
  );
}
