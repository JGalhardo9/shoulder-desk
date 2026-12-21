/**
 * Visões salvas da lista de chamados: um conjunto de filtros com nome.
 * - Pessoal: só a pessoa vê; compartilhada: todos veem, só administrador cria, altera e apaga.
 * - A API devolve as compartilhadas primeiro. Abrir uma visão = GET /chamados?visao=<id>.
 */
import { IconBookmark, IconBookmarkPlus, IconDeviceFloppy, IconPencil, IconTrash } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";

import { api } from "@/api/client";
import type { FiltrosLista, VisaoSalva } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Confirmar } from "@/components/Confirmar";
import { ErroFormulario } from "@/components/Estados";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { Modal } from "@/ui/Modal";
import { MOLA_VIVA } from "@/ui/movimento";
import { Selecao } from "@/ui/Selecao";

export function useVisoes() {
  return useQuery({ queryKey: ["visoes"], queryFn: () => api<VisaoSalva[]>("/visoes"), staleTime: 60_000 });
}

/** Forma única dos filtros, para comparar a lista atual com a visão (sem aba = "em aberto", como na API). */
export function normalizar(f: FiltrosLista): string {
  return JSON.stringify({
    aba: f.aba ?? "em_aberto",
    status_id: f.status_id ?? null,
    grupo_id: f.grupo_id ?? null,
    operador_id: f.operador_id ?? null,
    solicitante_id: f.solicitante_id ?? null,
    prioridade_id: f.prioridade_id ?? null,
    tag_id: [...new Set(f.tag_id ?? [])].sort((a, b) => a - b),
    busca: f.busca?.trim() || null,
  });
}

type Edicao = { modo: "criar" } | { modo: "renomear"; visao: VisaoSalva };

export function VisoesSalvas({
  visaoId,
  filtrosAtuais,
  aoAbrir,
}: {
  visaoId: number | null;
  filtrosAtuais: FiltrosLista;
  /** null = sair da visão (mantém os filtros na tela) */
  aoAbrir: (v: VisaoSalva | null) => void;
}) {
  const { usuario } = useUsuario();
  const ehAdmin = usuario?.perfil === "A";
  const queryClient = useQueryClient();
  const avisar = useAvisos();
  const visoes = useVisoes();
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [nome, setNome] = useState("");
  const [compartilhada, setCompartilhada] = useState(false);
  const [apagando, setApagando] = useState<VisaoSalva | null>(null);

  const lista = visoes.data ?? [];
  const atual = lista.find((v) => v.id === visaoId) ?? null;
  const podeEditar = (v: VisaoSalva) => !v.compartilhada || ehAdmin;
  const alterada = atual !== null && normalizar(atual.filtros) !== normalizar(filtrosAtuais);
  const atualizar = () => queryClient.invalidateQueries({ queryKey: ["visoes"] });

  const salvar = useMutation({
    mutationFn: (e: Edicao) =>
      e.modo === "criar"
        ? api<VisaoSalva>("/visoes", { metodo: "POST", corpo: { nome: nome.trim(), compartilhada, filtros: filtrosAtuais } })
        : api<VisaoSalva>(`/visoes/${e.visao.id}`, { metodo: "PATCH", corpo: { nome: nome.trim() } }),
    onSuccess: (v, e) => {
      setEdicao(null);
      if (e.modo === "criar") {
        aoAbrir(v);
        avisar({ tipo: "sucesso", mensagem: `Visão “${v.nome}” salva${v.compartilhada ? " e compartilhada com todos" : ""}.` });
      } else avisar({ tipo: "sucesso", mensagem: `Visão renomeada para “${v.nome}”.` });
    },
    onSettled: atualizar,
  });

  const gravarFiltros = useMutation({
    mutationFn: (v: VisaoSalva) => api<VisaoSalva>(`/visoes/${v.id}`, { metodo: "PATCH", corpo: { filtros: filtrosAtuais } }),
    onSuccess: (v) => avisar({ tipo: "sucesso", mensagem: `Visão “${v.nome}” atualizada com os filtros atuais.` }),
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível salvar a visão", mensagem: erro.message }),
    onSettled: atualizar,
  });

  const apagar = useMutation({
    mutationFn: (v: VisaoSalva) => api(`/visoes/${v.id}`, { metodo: "DELETE" }),
    onSuccess: (_r, v) => {
      setApagando(null);
      if (v.id === visaoId) aoAbrir(null);
      avisar({ tipo: "info", mensagem: `Visão “${v.nome}” apagada.` });
    },
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível apagar", mensagem: erro.message }),
    onSettled: atualizar,
  });

  function abrirEdicao(e: Edicao) {
    setNome(e.modo === "renomear" ? e.visao.nome : "");
    setCompartilhada(false);
    salvar.reset();
    setEdicao(e);
  }

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (edicao && !salvar.isPending && nome.trim()) salvar.mutate(edicao);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Selecao
        aria-label="Abrir uma visão salva"
        compacto
        className="w-52"
        vazio={visoes.isPending ? "Carregando visões…" : visoes.error ? "Visões indisponíveis" : lista.length ? "Visões salvas" : "Nenhuma visão salva"}
        disabled={!visoes.data || lista.length === 0}
        value={atual ? String(atual.id) : ""}
        onChange={(e) => aoAbrir(lista.find((v) => String(v.id) === e.currentTarget.value) ?? null)}
        opcoes={lista.map((v) => ({ valor: v.id, rotulo: v.nome, grupo: v.compartilhada ? "Compartilhadas" : "Minhas" }))}
      />
      <AnimatePresence initial={false}>
        {atual && podeEditar(atual) && (
          <motion.span
            key="acoes"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={MOLA_VIVA}
            className="flex items-center gap-1"
          >
            {alterada && (
              <Botao
                tamanho="sm"
                variante="secundario"
                icone={<IconDeviceFloppy size={14} />}
                carregando={gravarFiltros.isPending}
                onClick={() => gravarFiltros.mutate(atual)}
                title="Guardar nesta visão os filtros que estão na tela"
              >
                Salvar alterações
              </Botao>
            )}
            <BotaoIcone rotulo={`Renomear a visão ${atual.nome}`} onClick={() => abrirEdicao({ modo: "renomear", visao: atual })} className="size-8">
              <IconPencil size={15} />
            </BotaoIcone>
            <BotaoIcone
              rotulo={`Apagar a visão ${atual.nome}`}
              onClick={() => setApagando(atual)}
              className="size-8 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
            >
              <IconTrash size={15} />
            </BotaoIcone>
          </motion.span>
        )}
      </AnimatePresence>
      {atual && alterada && !podeEditar(atual) && <span className="text-xs text-suave">filtros mudados (visão compartilhada)</span>}
      <Botao tamanho="sm" variante="fantasma" icone={<IconBookmarkPlus size={14} />} onClick={() => abrirEdicao({ modo: "criar" })}>
        Salvar visão
      </Botao>

      <Modal aberto={edicao !== null} aoFechar={() => setEdicao(null)} titulo={edicao?.modo === "renomear" ? "Renomear visão" : "Salvar os filtros como visão"}>
        <form onSubmit={enviar} className="flex flex-col gap-4">
          <Campo
            rotulo="Nome da visão"
            icone={<IconBookmark size={16} />}
            value={nome}
            onChange={(e) => setNome(e.currentTarget.value)}
            required
            maxLength={100}
            placeholder="Ex.: Fiscal na fila"
            data-autofocus
          />
          {edicao?.modo === "criar" && (
            <>
              <p className="text-xs text-suave">Guarda a aba, os filtros e a busca que estão na tela agora.</p>
              {ehAdmin && (
                <label className="flex items-start gap-2.5 text-sm">
                  <input type="checkbox" checked={compartilhada} onChange={(e) => setCompartilhada(e.currentTarget.checked)} className="mt-0.5 accent-marca-500" />
                  <span>
                    Compartilhar com todos
                    <span className="block text-xs text-suave">Aparece para todas as pessoas, antes das visões pessoais. Só administradores alteram.</span>
                  </span>
                </label>
              )}
            </>
          )}
          <ErroFormulario mensagem={salvar.error?.message} />
          <div className="flex justify-end gap-2">
            <Botao type="button" variante="fantasma" onClick={() => setEdicao(null)}>
              Cancelar
            </Botao>
            <Botao type="submit" carregando={salvar.isPending} disabled={!nome.trim()}>
              {edicao?.modo === "renomear" ? "Renomear" : "Salvar visão"}
            </Botao>
          </div>
        </form>
      </Modal>

      <Confirmar
        aberto={apagando !== null}
        titulo="Apagar visão?"
        rotuloAcao="Apagar"
        icone={<IconTrash size={15} />}
        carregando={apagar.isPending}
        aoConfirmar={() => apagando && !apagar.isPending && apagar.mutate(apagando)}
        aoFechar={() => setApagando(null)}
      >
        <p>
          A visão <strong className="font-medium">“{apagando?.nome}”</strong> será apagada
          {apagando?.compartilhada ? " para todas as pessoas" : ""}. Os chamados não mudam.
        </p>
      </Confirmar>
    </div>
  );
}
