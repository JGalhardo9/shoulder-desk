/**
 * Tela genérica de cadastro com campos próprios: lista com busca e filtro,
 * ativar/desativar na linha e formulário em modal, montado a partir de uma
 * descrição dos campos. Cada cadastro (status, unidades…) só descreve o que tem.
 *
 * Operador vê (consulta); só administrador cria e altera (a API também bloqueia).
 */
import {
  IconFolderOff,
  IconPencil,
  IconPlus,
  IconSearch,
  IconTrash,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";

import { api } from "@/api/client";
import { useUsuario } from "@/auth/UsuarioContexto";
import { Bloco, Cartao, ErroCarregar, Pagina } from "@/components/Pagina";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { Interruptor, Segmentado, Selo } from "@/ui/Controles";
import { Modal } from "@/ui/Modal";
import { DURACAO, EASE_SAIDA } from "@/ui/movimento";
import { AreaTexto, Entrada, Selecao, type Opcao } from "@/ui/Selecao";

/* ---------------- descrição dos campos do formulário ---------------- */

export type Valores = Record<string, string | boolean | string[] | number[]>;

interface CampoBase {
  chave: string;
  rotulo: string;
  ajuda?: ReactNode;
  obrigatorio?: boolean;
  /** ocupa a linha inteira (padrão: meia linha; texto longo e listas ocupam a linha toda) */
  inteiro?: boolean;
  /** some do formulário conforme os outros valores */
  visivel?: (v: Valores) => boolean;
}

export type CampoForm =
  | (CampoBase & { tipo: "texto"; max?: number; placeholder?: string })
  | (CampoBase & { tipo: "numero"; min?: number; passo?: number })
  | (CampoBase & {
      tipo: "area";
      max?: number;
      placeholder?: string;
      linhas?: number;
    })
  | (CampoBase & { tipo: "selecao"; opcoes: Opcao[]; vazio?: string })
  | (CampoBase & { tipo: "booleano"; descricao?: string })
  | (CampoBase & { tipo: "cor" })
  /** um item por linha (ex.: opções de uma lista) */
  | (CampoBase & { tipo: "linhas"; placeholder?: string })
  /** componente próprio (ex.: escolher e ordenar campos extras) */
  | (CampoBase & {
      tipo: "proprio";
      render: (
        valor: Valores[string],
        mudar: (v: Valores[string]) => void,
        todos: Valores,
      ) => ReactNode;
    });

export interface Coluna<T> {
  titulo: string;
  render: (item: T) => ReactNode;
  classe?: string;
}

interface ItemBase {
  id: number;
  ativo: boolean;
}

export interface ConfigTela<T extends ItemBase> {
  recurso: string; // rota da API, ex.: "status"
  titulo: string;
  singular: string; // "status", "unidade"…
  descricao?: ReactNode;
  colunas: Coluna<T>[];
  campos: CampoForm[];
  /** nome que aparece nos avisos e no título do modal */
  nome: (item: T) => string;
  /** texto em que a busca procura */
  textoBusca: (item: T) => string;
  paraFormulario: (item: T | null) => Valores;
  paraApi: (v: Valores, item: T | null) => Record<string, unknown>;
  /** formulário largo (muitos campos) */
  largo?: boolean;
  /** itens do próprio usuário (ex.: frases prontas): qualquer operador cria e altera */
  doUsuario?: boolean;
  /** só apagar (sem ativar/desativar): itens pessoais, como frases prontas */
  apagavel?: boolean;
  /** texto extra na confirmação de apagar */
  avisoApagar?: string;
  /** filtros extras acima da lista (recebem e devolvem a lista) */
  filtrosExtras?: { render: () => ReactNode; aplicar: (itens: T[]) => T[] };
  ordenar?: (a: T, b: T) => number;
}

type FiltroAtivo = "true" | "false" | "todos";

const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/* ---------------- tela ---------------- */

export function TelaCadastro<T extends ItemBase>(cfg: ConfigTela<T>) {
  const { usuario } = useUsuario();
  const podeAlterar = cfg.doUsuario
    ? usuario?.perfil === "O" || usuario?.perfil === "A"
    : usuario?.perfil === "A";
  const queryClient = useQueryClient();
  const avisar = useAvisos();
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<FiltroAtivo>("true");
  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState<T | null>(null);
  const [valores, setValores] = useState<Valores>({});
  const [apagando, setApagando] = useState<T | null>(null);

  const chave = ["cadastros", cfg.recurso];
  const lista = useQuery({
    queryKey: chave,
    queryFn: () => api<T[]>(`/${cfg.recurso}`),
  });

  const salvar = useMutation({
    mutationFn: ({
      id,
      corpo,
    }: {
      id?: number;
      corpo: Record<string, unknown>;
    }) =>
      id
        ? api<T>(`/${cfg.recurso}/${id}`, { metodo: "PATCH", corpo })
        : api<T>(`/${cfg.recurso}`, { metodo: "POST", corpo }),
    onMutate: async ({ id, corpo }) => {
      // interruptor: muda na hora; a API confirma depois
      if (!id || Object.keys(corpo).join() !== "ativo") return;
      await queryClient.cancelQueries({ queryKey: chave });
      const antes = queryClient.getQueryData<T[]>(chave);
      queryClient.setQueryData<T[]>(chave, (v) =>
        v?.map((i) =>
          i.id === id ? { ...i, ativo: corpo.ativo as boolean } : i,
        ),
      );
      return { antes };
    },
    onError: (erro, _d, ctx) => {
      if (ctx?.antes) queryClient.setQueryData(chave, ctx.antes);
      avisar({
        tipo: "erro",
        titulo: "Não foi possível salvar",
        mensagem: erro.message,
      });
    },
    // outros cadastros e o catálogo podem mostrar este item
    onSettled: () =>
      Promise.all(
        ["cadastros", "catalogo", "opcoes"].map((k) =>
          queryClient.invalidateQueries({ queryKey: [k] }),
        ),
      ),
  });

  const apagar = useMutation({
    mutationFn: (item: T) =>
      api(`/${cfg.recurso}/${item.id}`, { metodo: "DELETE" }),
    onSuccess: (_r, item) => {
      queryClient.setQueryData<T[]>(chave, (v) =>
        v?.filter((i) => i.id !== item.id),
      );
      setApagando(null);
      avisar({ tipo: "sucesso", mensagem: `“${cfg.nome(item)}” apagado(a).` });
    },
    onError: (erro) => {
      setApagando(null);
      avisar({
        tipo: "erro",
        titulo: "Não foi possível apagar",
        mensagem: erro.message,
      });
    },
    onSettled: () =>
      Promise.all(
        ["cadastros", "opcoes", "catalogo"].map((k) =>
          queryClient.invalidateQueries({ queryKey: [k] }),
        ),
      ),
  });

  const itens = useMemo(() => {
    let r = lista.data ?? [];
    if (filtro !== "todos" && !cfg.apagavel)
      r = r.filter((i) => i.ativo === (filtro === "true"));
    if (cfg.filtrosExtras) r = cfg.filtrosExtras.aplicar(r);
    const termo = semAcento(busca.trim());
    if (termo)
      r = r.filter((i) => semAcento(cfg.textoBusca(i)).includes(termo));
    return cfg.ordenar ? [...r].sort(cfg.ordenar) : r;
  }, [lista.data, filtro, busca, cfg]);

  function abrir(item: T | null) {
    setEditando(item);
    setValores(cfg.paraFormulario(item));
    setModal(true);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    salvar.mutate(
      { id: editando?.id, corpo: cfg.paraApi(valores, editando) },
      {
        onSuccess: (item) => {
          setModal(false);
          avisar({
            tipo: "sucesso",
            mensagem: `“${cfg.nome(item)}” salvo(a).`,
          });
        },
      },
    );
  }

  const camposVisiveis = cfg.campos.filter(
    (c) => !c.visivel || c.visivel(valores),
  );
  const faltando = camposVisiveis.filter(
    (c) => c.obrigatorio && vazio(valores[c.chave]),
  );

  return (
    <Pagina
      titulo={cfg.titulo}
      descricao={
        cfg.descricao ??
        (podeAlterar
          ? "Apague o que nunca foi usado. O que já está em chamados, desative: some das listas de escolha e o histórico é mantido."
          : "Consulta. Só administradores podem alterar.")
      }
      acoes={
        podeAlterar && (
          <Botao icone={<IconPlus size={16} />} onClick={() => abrir(null)}>
            Novo(a) {cfg.singular}
          </Botao>
        )
      }
    >
      <Bloco className="flex flex-wrap items-center gap-3">
        <Campo
          placeholder="Buscar"
          aria-label="Buscar"
          icone={<IconSearch size={16} />}
          value={busca}
          onChange={(e) => setBusca(e.currentTarget.value)}
          className="w-full sm:w-72"
        />
        {cfg.filtrosExtras?.render()}
        {!cfg.apagavel && (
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
        )}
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
          <Cartao className="overflow-x-auto">
            {lista.isPending ? (
              <div
                className="flex flex-col gap-3 p-5"
                aria-busy="true"
                aria-label="Carregando"
              >
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="esqueleto h-9 rounded-lg" />
                ))}
              </div>
            ) : itens.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-superficie-2 text-suave">
                  <IconFolderOff size={24} />
                </span>
                <p className="text-sm text-suave">
                  {busca
                    ? "Nada encontrado. Tente outra busca ou mude o filtro."
                    : cfg.apagavel
                      ? `Nenhum(a) ${cfg.singular} ainda.`
                      : "Nenhum item nesta situação."}
                </p>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-borda text-left text-xs text-suave">
                    {cfg.colunas.map((c) => (
                      <th
                        key={c.titulo}
                        className={cn("px-5 py-3 font-medium", c.classe)}
                      >
                        {c.titulo}
                      </th>
                    ))}
                    <th className="w-28 px-5 py-3 text-right font-medium">
                      {podeAlterar ? "Ações" : "Situação"}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((item, i) => (
                    <motion.tr
                      key={item.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{
                        opacity: 1,
                        x: 0,
                        transition: {
                          duration: DURACAO.entrada,
                          ease: EASE_SAIDA,
                          delay: Math.min(i, 12) * 0.025,
                        },
                      }}
                      className={cn(
                        "group border-b border-borda last:border-0 hover:bg-superficie-2/60",
                        !item.ativo && "text-suave",
                      )}
                    >
                      {cfg.colunas.map((c) => (
                        <td
                          key={c.titulo}
                          className={cn("px-5 py-3 align-middle", c.classe)}
                        >
                          {c.render(item)}
                        </td>
                      ))}
                      <td className="px-5 py-2">
                        <div className="flex items-center justify-end gap-2">
                          {podeAlterar ? (
                            <>
                              <BotaoIcone
                                rotulo={`Editar ${cfg.nome(item)}`}
                                onClick={() => abrir(item)}
                                className="size-8 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
                              >
                                <IconPencil size={16} />
                              </BotaoIcone>
                              <BotaoIcone
                                rotulo={`Apagar ${cfg.nome(item)}`}
                                onClick={() => setApagando(item)}
                                className="size-8 opacity-60 group-hover:opacity-100 hover:bg-red-500/10 hover:text-red-600 focus-visible:opacity-100 dark:hover:text-red-400"
                              >
                                <IconTrash size={16} />
                              </BotaoIcone>
                              {!cfg.apagavel && (
                                <Interruptor
                                  ligado={item.ativo}
                                  aoMudar={(v) =>
                                    salvar.mutate(
                                      { id: item.id, corpo: { ativo: v } },
                                      {
                                        onSuccess: () =>
                                          avisar({
                                            tipo: "info",
                                            mensagem: `“${cfg.nome(item)}” ${v ? "ativado(a)" : "desativado(a)"}.`,
                                          }),
                                      },
                                    )
                                  }
                                  rotulo={
                                    item.ativo
                                      ? `Desativar ${cfg.nome(item)}`
                                      : `Ativar ${cfg.nome(item)}`
                                  }
                                />
                              )}
                            </>
                          ) : (
                            <Selo cor={item.ativo ? "verde" : "cinza"} ponto>
                              {item.ativo ? "Ativo" : "Inativo"}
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

      {podeAlterar && (
        <Modal
          aberto={apagando !== null}
          aoFechar={() => setApagando(null)}
          titulo={`Apagar ${cfg.singular}?`}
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
            <strong className="font-medium">
              “{apagando && cfg.nome(apagando)}”
            </strong>{" "}
            será apagado(a) de vez.
          </p>
          <p className="mt-2 text-sm text-suave">
            {cfg.avisoApagar ??
              (cfg.apagavel
                ? "As respostas que já usaram continuam com o texto."
                : "Se já estiver em uso em algum chamado, não dá para apagar: nesse caso, desative para tirar das listas.")}
          </p>
        </Modal>
      )}

      <Modal
        aberto={modal}
        aoFechar={() => setModal(false)}
        titulo={editando ? `Editar ${cfg.singular}` : `Novo(a) ${cfg.singular}`}
        largura={cfg.largo ? "xl" : "lg"}
        rodape={
          <div className="flex items-center justify-end gap-2">
            {faltando.length > 0 && (
              <span className="mr-auto text-xs text-suave">
                Falta: {faltando.map((c) => c.rotulo.toLowerCase()).join(", ")}
              </span>
            )}
            <Botao
              type="button"
              variante="fantasma"
              onClick={() => setModal(false)}
            >
              Cancelar
            </Botao>
            <Botao
              type="submit"
              form="form-cadastro"
              carregando={salvar.isPending}
              disabled={faltando.length > 0}
            >
              Salvar
            </Botao>
          </div>
        }
      >
        <form
          id="form-cadastro"
          onSubmit={enviar}
          className="grid gap-4 sm:grid-cols-2"
        >
          {camposVisiveis.map((c) => (
            <div
              key={c.chave}
              className={cn(
                "flex flex-col gap-1",
                (c.inteiro ?? (c.tipo === "area" || c.tipo === "linhas")) &&
                  "sm:col-span-2",
              )}
            >
              <CampoFormulario
                campo={c}
                valores={valores}
                mudar={(v) =>
                  setValores((atual) => ({ ...atual, [c.chave]: v }))
                }
              />
              {c.ajuda && <p className="text-xs text-suave">{c.ajuda}</p>}
            </div>
          ))}
        </form>
      </Modal>
    </Pagina>
  );
}

function vazio(v: Valores[string] | undefined) {
  if (v === undefined || v === "") return true;
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

function CampoFormulario({
  campo: c,
  valores,
  mudar,
}: {
  campo: CampoForm;
  valores: Valores;
  mudar: (v: Valores[string]) => void;
}) {
  const valor = valores[c.chave];
  const texto = typeof valor === "string" ? valor : "";
  switch (c.tipo) {
    case "texto":
      return (
        <Entrada
          rotulo={c.rotulo}
          value={texto}
          onChange={(e) => mudar(e.currentTarget.value)}
          required={c.obrigatorio}
          maxLength={c.max}
          placeholder={c.placeholder}
        />
      );
    case "numero":
      return (
        <Entrada
          rotulo={c.rotulo}
          type="number"
          value={texto}
          onChange={(e) => mudar(e.currentTarget.value)}
          required={c.obrigatorio}
          min={c.min}
          step={c.passo ?? 1}
        />
      );
    case "area":
      return (
        <AreaTexto
          rotulo={c.rotulo}
          value={texto}
          onChange={(e) => mudar(e.currentTarget.value)}
          required={c.obrigatorio}
          maxLength={c.max}
          placeholder={c.placeholder}
          rows={c.linhas ?? 4}
        />
      );
    case "linhas":
      return (
        <AreaTexto
          rotulo={c.rotulo}
          value={Array.isArray(valor) ? valor.join("\n") : texto}
          onChange={(e) => mudar(e.currentTarget.value.split("\n"))}
          required={c.obrigatorio}
          placeholder={c.placeholder}
          rows={6}
        />
      );
    case "selecao":
      return (
        <Selecao
          rotulo={c.rotulo}
          value={texto}
          onChange={(e) => mudar(e.currentTarget.value)}
          required={c.obrigatorio}
          opcoes={c.opcoes}
          vazio={c.vazio ?? (c.obrigatorio ? "Escolha…" : "Nenhum(a)")}
        />
      );
    case "booleano":
      return (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-borda p-3 transition-colors hover:border-borda-forte">
          <Interruptor
            ligado={valor === true}
            aoMudar={mudar}
            rotulo={c.rotulo}
          />
          <span className="text-sm">
            <span className="block font-medium">{c.rotulo}</span>
            {c.descricao && (
              <span className="block text-xs text-suave">{c.descricao}</span>
            )}
          </span>
        </label>
      );
    case "cor":
      return (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-suave">{c.rotulo}</span>
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label={c.rotulo}
              value={texto || "#6d5dfc"}
              onChange={(e) => mudar(e.currentTarget.value)}
              className="size-10 cursor-pointer rounded-xl border border-borda bg-superficie p-1"
            />
            <span className="font-mono text-xs text-suave">
              {texto || "sem cor"}
            </span>
            {texto && (
              <button
                type="button"
                onClick={() => mudar("")}
                className="text-xs text-suave underline-offset-2 hover:text-texto hover:underline"
              >
                tirar
              </button>
            )}
          </div>
        </div>
      );
    case "proprio":
      return (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-suave">
            {c.rotulo}
            {c.obrigatorio && <span className="ml-0.5 text-marca-400">*</span>}
          </span>
          {c.render(valor, mudar, valores)}
        </div>
      );
  }
}

/* ---------------- ajudas para as configurações ---------------- */

/** "" -> null; texto com espaços nas pontas -> aparado. */
export const textoOuNulo = (v: Valores[string] | undefined) =>
  typeof v === "string" && v.trim() ? v.trim() : null;
export const numeroOuNulo = (v: Valores[string] | undefined) =>
  typeof v === "string" && v.trim() !== "" ? Number(v) : null;

/** Opções de um cadastro simples (categorias, grupos…) para um <select>. */
export function useOpcoes(
  recurso: string,
  rotulo: (i: { id: number; nome: string }) => string = (i) => i.nome,
) {
  const consulta = useQuery({
    queryKey: ["cadastros", recurso],
    queryFn: () =>
      api<{ id: number; nome: string; ativo: boolean }[]>(`/${recurso}`),
  });
  const todos = consulta.data ?? [];
  return {
    todos,
    // inativos continuam na lista (marcados) para não sumir de um registro que já os usa
    opcoes: todos.map((i) => ({
      valor: String(i.id),
      rotulo: i.ativo ? rotulo(i) : `${rotulo(i)} (inativo)`,
    })),
    nome: (id: number | null | undefined) =>
      todos.find((i) => i.id === id)?.nome ?? "—",
  };
}
