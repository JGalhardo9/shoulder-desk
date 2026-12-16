/**
 * Gerenciar acessos: perfil e equipes de cada pessoa (a unidade vem do login). Quem entra pelo Okta
 * pela 1ª vez é cadastrado sozinho como solicitante; o admin ajusta aqui ou bloqueia.
 * "Dar acesso" serve para já deixar alguém pronto (ex.: operador) antes da 1ª entrada.
 */
import { IconPencil, IconSearch, IconShieldLock, IconUserPlus, IconUsers } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";

import { api } from "@/api/client";
import { NOME_PERFIL, type Cadastro, type Perfil, type UnidadeRef, type Usuario } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { Interruptor, Segmentado, Selo } from "@/ui/Controles";
import { useValorAtrasado } from "@/ui/hooks";
import { Modal } from "@/ui/Modal";
import { DURACAO, EASE_SAIDA } from "@/ui/movimento";

type FiltroPerfil = Perfil | "todos";
type FiltroAtivo = "true" | "false" | "todos";

const COR_PERFIL: Record<Perfil, "marca" | "amarelo" | "cinza"> = { A: "amarelo", O: "marca", S: "cinza" };

const EXPLICA_PERFIL: Record<Perfil, string> = {
  S: "Abre e acompanha os próprios chamados.",
  O: "Atende chamados das equipes em que está.",
  A: "Atende e também gerencia cadastros e acessos.",
};

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes.at(-1)![0] : "")).toUpperCase();
}

interface Formulario {
  nome: string;
  email: string;
  perfil: Perfil;
  grupos_ids: number[];
}

const VAZIO: Formulario = { nome: "", email: "", perfil: "S", grupos_ids: [] };

export function Acessos() {
  const { usuario: eu } = useUsuario();
  const ehAdmin = eu?.perfil === "A";
  const queryClient = useQueryClient();
  const avisar = useAvisos();

  const [busca, setBusca] = useState("");
  const buscaAtrasada = useValorAtrasado(busca, 300);
  const [perfil, setPerfil] = useState<FiltroPerfil>("todos");
  const [ativo, setAtivo] = useState<FiltroAtivo>("true");
  const [editando, setEditando] = useState<Usuario | null>(null);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<Formulario>(VAZIO);

  const usuarios = useQuery({
    queryKey: ["usuarios", perfil, ativo, buscaAtrasada],
    queryFn: () =>
      api<Usuario[]>("/usuarios", {
        params: { perfil: perfil === "todos" ? undefined : perfil, ativo: ativo === "todos" ? undefined : ativo, busca: buscaAtrasada },
      }),
    placeholderData: (anterior) => anterior,
  });
  const unidades = useQuery({ queryKey: ["cadastros", "unidades"], queryFn: () => api<UnidadeRef[]>("/unidades") });
  const grupos = useQuery({ queryKey: ["cadastros", "grupos", "ativos"], queryFn: () => api<Cadastro[]>("/grupos", { params: { ativo: true } }) });

  const nomeUnidade = new Map((unidades.data ?? []).map((u) => [u.id, `${u.codigo} · ${u.nome}`]));
  const nomeGrupo = new Map((grupos.data ?? []).map((g) => [g.id, g.nome]));

  const salvar = useMutation({
    mutationFn: ({ id, corpo }: { id?: number; corpo: Record<string, unknown> }) =>
      id ? api<Usuario>(`/usuarios/${id}`, { metodo: "PATCH", corpo }) : api<Usuario>("/usuarios", { metodo: "POST", corpo }),
    onError: (erro) => avisar({ tipo: "erro", titulo: "Não foi possível salvar", mensagem: erro.message }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["usuarios"] });
      // nome novo aparece já no "Trocar perfil" e no topo
      queryClient.invalidateQueries({ queryKey: ["perfis-teste"] });
      queryClient.invalidateQueries({ queryKey: ["usuario-atual"] });
    },
  });

  function abrir(u: Usuario | null) {
    setEditando(u);
    setForm(
      u
        ? { nome: u.nome, email: u.email, perfil: u.perfil, grupos_ids: u.grupos_ids }
        : VAZIO,
    );
    setModal(true);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    const corpo = {
      nome: form.nome,
      email: form.email,
      perfil: form.perfil,
      grupos_ids: form.perfil === "S" ? [] : form.grupos_ids,
    };
    salvar.mutate(
      { id: editando?.id, corpo },
      {
        onSuccess: (u) => {
          setModal(false);
          avisar({ tipo: "sucesso", mensagem: editando ? `Acesso de “${u.nome}” atualizado.` : `“${u.nome}” agora tem acesso.` });
        },
      },
    );
  }

  function alternarAtivo(u: Usuario, valor: boolean) {
    salvar.mutate(
      { id: u.id, corpo: { ativo: valor } },
      { onSuccess: () => avisar({ tipo: "info", mensagem: valor ? `Acesso de “${u.nome}” liberado.` : `Acesso de “${u.nome}” bloqueado.` }) },
    );
  }

  const alternarGrupo = (id: number) =>
    setForm((f) => ({ ...f, grupos_ids: f.grupos_ids.includes(id) ? f.grupos_ids.filter((g) => g !== id) : [...f.grupos_ids, id] }));

  const lista = usuarios.data ?? [];
  const valido = form.nome.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim());

  return (
    <Pagina
      titulo="Acessos"
      descricao={ehAdmin ? "Quem entra pelo Okta pela primeira vez aparece aqui como solicitante. Ajuste o perfil e as equipes, ou bloqueie o acesso. A unidade vem do login." : "Consulta dos acessos. Só administradores podem alterar."}
      acoes={
        ehAdmin && (
          <Botao icone={<IconUserPlus size={16} />} onClick={() => abrir(null)}>
            Dar acesso
          </Botao>
        )
      }
    >
      <Bloco className="flex flex-wrap items-center gap-3">
        <Campo
          placeholder="Buscar por nome ou e-mail"
          aria-label="Buscar por nome ou e-mail"
          icone={<IconSearch size={16} />}
          value={busca}
          onChange={(e) => setBusca(e.currentTarget.value)}
          className="w-full sm:w-72"
        />
        <Segmentado
          rotulo="Perfil"
          valor={perfil}
          aoMudar={setPerfil}
          opcoes={[
            { valor: "todos", rotulo: "Todos" },
            { valor: "S", rotulo: "Solicitantes" },
            { valor: "O", rotulo: "Operadores" },
            { valor: "A", rotulo: "Administradores" },
          ]}
        />
        <Segmentado
          rotulo="Situação"
          valor={ativo}
          aoMudar={setAtivo}
          opcoes={[
            { valor: "true", rotulo: "Com acesso" },
            { valor: "false", rotulo: "Bloqueados" },
            { valor: "todos", rotulo: "Todos" },
          ]}
        />
        {usuarios.data && (
          <span className="ml-auto text-xs text-suave" aria-live="polite">
            {lista.length} {lista.length === 1 ? "pessoa" : "pessoas"}
          </span>
        )}
      </Bloco>

      <Bloco>
        {usuarios.error ? (
          <ErroCarregar erro={usuarios.error} />
        ) : (
          <Cartao className="overflow-x-auto">
            {usuarios.isPending ? (
              <div className="flex flex-col gap-3 p-5" aria-busy="true">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="esqueleto h-10 rounded-xl" />
                ))}
              </div>
            ) : lista.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-superficie-2 text-suave">
                  <IconUsers size={24} />
                </span>
                <p className="text-sm text-suave">Ninguém encontrado com esses filtros.</p>
              </div>
            ) : (
              <table className={cn("w-full text-sm transition-opacity", usuarios.isPlaceholderData && "opacity-60")}>
                <thead>
                  <tr className="border-b border-borda text-left text-xs text-suave">
                    <th className="px-5 py-3 font-medium">Pessoa</th>
                    <th className="px-5 py-3 font-medium">Perfil</th>
                    <th className="px-5 py-3 font-medium" title="Vem do login (Okta)">Unidade</th>
                    <th className="px-5 py-3 font-medium">Equipes</th>
                    <th className="px-5 py-3 text-right font-medium">{ehAdmin ? "Acesso" : "Situação"}</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((u, i) => (
                    <motion.tr
                      key={u.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0, transition: { duration: DURACAO.entrada, ease: EASE_SAIDA, delay: Math.min(i, 10) * 0.03 } }}
                      className="group border-b border-borda last:border-0 hover:bg-superficie-2/60"
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white",
                              u.ativo ? "bg-gradient-to-br from-marca-400 to-fuchsia-500" : "bg-borda-forte",
                            )}
                          >
                            {iniciais(u.nome)}
                          </span>
                          <span className="min-w-0">
                            <span className={cn("block truncate font-medium", !u.ativo && "text-suave line-through decoration-borda-forte")}>
                              {u.nome}
                              {u.id === eu?.id && <span className="ml-2 text-xs font-normal text-suave">(você)</span>}
                            </span>
                            <span className="block truncate text-xs text-suave">{u.email}</span>
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <Selo cor={COR_PERFIL[u.perfil]}>
                          {u.perfil === "A" && <IconShieldLock size={12} />}
                          {NOME_PERFIL[u.perfil]}
                        </Selo>
                      </td>
                      <td className="px-5 py-3 text-suave">{u.unidade_id ? (nomeUnidade.get(u.unidade_id) ?? `#${u.unidade_id}`) : "—"}</td>
                      <td className="px-5 py-3">
                        {u.grupos_ids.length === 0 ? (
                          <span className="text-suave">—</span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                            {u.grupos_ids.map((g) => (
                              <span key={g} className="rounded-md bg-superficie-2 px-1.5 py-0.5 text-xs">
                                {nomeGrupo.get(g) ?? `#${g}`}
                              </span>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-2">
                        <div className="flex items-center justify-end gap-2">
                          {ehAdmin ? (
                            <>
                              <BotaoIcone rotulo={`Editar ${u.nome}`} onClick={() => abrir(u)} className="size-8 opacity-60 group-hover:opacity-100 focus-visible:opacity-100">
                                <IconPencil size={16} />
                              </BotaoIcone>
                              <Interruptor
                                ligado={u.ativo}
                                desabilitado={u.id === eu?.id}
                                aoMudar={(v) => alternarAtivo(u, v)}
                                rotulo={u.id === eu?.id ? "Você não pode bloquear o seu próprio acesso" : u.ativo ? `Bloquear ${u.nome}` : `Liberar ${u.nome}`}
                              />
                            </>
                          ) : (
                            <Selo cor={u.ativo ? "verde" : "cinza"} ponto>
                              {u.ativo ? "Com acesso" : "Bloqueado"}
                            </Selo>
                          )}
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            )}
          </Cartao>
        )}
      </Bloco>

      <Modal aberto={modal} aoFechar={() => setModal(false)} titulo={editando ? `Editar acesso de ${editando.nome}` : "Dar acesso"} largura="lg">
        <form onSubmit={enviar} className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.currentTarget.value })} required maxLength={150} data-autofocus />
            <Campo
              rotulo="E-mail (o do Google Workspace)"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.currentTarget.value })}
              required
              maxLength={200}
              placeholder="nome@shoulder.com.br"
            />
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-xs font-medium text-suave">Perfil</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {(["S", "O", "A"] as Perfil[]).map((p) => {
                const eleMesmo = editando?.id === eu?.id && p !== "A";
                return (
                  <label
                    key={p}
                    className={cn(
                      "flex cursor-pointer flex-col gap-1 rounded-xl border p-3 transition-colors",
                      form.perfil === p ? "border-marca-500/70 bg-marca-500/8" : "border-borda hover:border-borda-forte",
                      eleMesmo && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="radio"
                        name="perfil"
                        value={p}
                        checked={form.perfil === p}
                        disabled={eleMesmo}
                        onChange={() => setForm({ ...form, perfil: p })}
                        className="accent-marca-500"
                      />
                      {NOME_PERFIL[p]}
                    </span>
                    <span className="text-xs text-suave">{EXPLICA_PERFIL[p]}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <p className="text-xs text-suave">A unidade vem do login (Okta) e é atualizada a cada entrada.</p>

          <AnimatePresence initial={false}>
            {form.perfil !== "S" && (
              <motion.fieldset
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <legend className="mb-2 text-xs font-medium text-suave">{form.perfil === "A" ? "Equipes que coordena (vê os indicadores delas no Dashboard)" : "Equipes em que atende"}</legend>
                <div className="flex flex-wrap gap-2">
                  {(grupos.data ?? []).map((g) => {
                    const marcado = form.grupos_ids.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        aria-pressed={marcado}
                        onClick={() => alternarGrupo(g.id)}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                          marcado ? "border-marca-500/70 bg-marca-500/12 text-marca-600 dark:text-marca-300" : "border-borda text-suave hover:border-borda-forte hover:text-texto",
                        )}
                      >
                        {marcado ? "✓ " : ""}
                        {g.nome}
                      </button>
                    );
                  })}
                </div>
                {form.grupos_ids.length === 0 && <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">Sem equipe, a pessoa não recebe chamados na fila.</p>}
              </motion.fieldset>
            )}
          </AnimatePresence>

          <div className="flex justify-end gap-2">
            <Botao type="button" variante="fantasma" onClick={() => setModal(false)}>
              Cancelar
            </Botao>
            <Botao type="submit" carregando={salvar.isPending} disabled={!valido}>
              {editando ? "Salvar" : "Dar acesso"}
            </Botao>
          </div>
        </form>
      </Modal>
    </Pagina>
  );
}
