/**
 * Cadastros com campos próprios: cada um só descreve colunas e campos; a tela
 * (lista, busca, modal, ativar/desativar) é a mesma — TelaCadastro.
 */
import {
  IconArrowDown,
  IconArrowUp,
  IconPaperclip,
  IconPlus,
  IconX,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { api } from "@/api/client";
import { useUsuarios } from "@/api/opcoes";
import {
  NOME_SITUACAO,
  type PrioridadeRef,
  type Situacao,
  type TipoCampo,
} from "@/api/tipos";
import {
  IconeEquipe,
  IconeSetor,
  ICONES_SETOR,
} from "@/pages/chamados/iconesSetor";
import { SeloPrioridade, SeloStatus, SeloTag } from "@/pages/chamados/visual";
import { Selo } from "@/ui/Controles";
import { Selecao } from "@/ui/Selecao";

import {
  numeroOuNulo,
  TelaCadastro,
  textoOuNulo,
  useOpcoes,
  type Valores,
} from "./TelaCadastro";

/* ===================== Tags ===================== */

interface TagItem {
  id: number;
  nome: string;
  cor: string | null;
  ativo: boolean;
}

export function Tags() {
  return (
    <TelaCadastro<TagItem>
      recurso="tags"
      titulo="Tags"
      singular="tag"
      descricao="Etiquetas internas dos chamados: só a equipe vê. Operadores aplicam no chamado e filtram a lista; só administradores cadastram."
      colunas={[{ titulo: "Tag", render: (t) => <SeloTag tag={t} className="text-xs" /> }]}
      campos={[
        { chave: "nome", rotulo: "Nome", tipo: "texto", max: 50, obrigatorio: true },
        { chave: "cor", rotulo: "Cor", tipo: "cor" },
      ]}
      nome={(t) => t.nome}
      textoBusca={(t) => t.nome}
      paraFormulario={(t) => ({ nome: t?.nome ?? "", cor: t?.cor ?? "" })}
      paraApi={(v) => ({ nome: v.nome, cor: textoOuNulo(v.cor) })}
      avisoApagar="A tag sai de todos os chamados em que estiver. Para só tirar das listas, desative."
    />
  );
}

/* ===================== Sub-categorias ===================== */

interface SubCategoria {
  id: number;
  categoria_id: number;
  categoria_nome: string;
  nome: string;
  ativo: boolean;
}

export function SubCategorias() {
  const categorias = useOpcoes("categorias");
  const [categoria, setCategoria] = useState("");
  return (
    <TelaCadastro<SubCategoria>
      recurso="sub-categorias"
      titulo="Sub-categorias"
      singular="sub-categoria"
      colunas={[
        {
          titulo: "Nome",
          render: (s) => <span className="font-medium">{s.nome}</span>,
        },
        {
          titulo: "Categoria",
          render: (s) => <span className="text-suave">{s.categoria_nome}</span>,
        },
      ]}
      campos={[
        {
          chave: "categoria_id",
          rotulo: "Categoria",
          tipo: "selecao",
          opcoes: categorias.opcoes,
          obrigatorio: true,
        },
        {
          chave: "nome",
          rotulo: "Nome",
          tipo: "texto",
          max: 100,
          obrigatorio: true,
        },
      ]}
      filtrosExtras={{
        render: () => (
          <Selecao
            compacto
            aria-label="Categoria"
            value={categoria}
            onChange={(e) => setCategoria(e.currentTarget.value)}
            vazio="Todas as categorias"
            opcoes={categorias.opcoes}
          />
        ),
        aplicar: (itens) =>
          categoria
            ? itens.filter((s) => String(s.categoria_id) === categoria)
            : itens,
      }}
      nome={(s) => s.nome}
      textoBusca={(s) => `${s.nome} ${s.categoria_nome}`}
      paraFormulario={(s) => ({
        categoria_id: s ? String(s.categoria_id) : categoria,
        nome: s?.nome ?? "",
      })}
      paraApi={(v) => ({ categoria_id: Number(v.categoria_id), nome: v.nome })}
    />
  );
}

/* ===================== Status ===================== */

interface StatusItem {
  id: number;
  nome: string;
  situacao: Situacao;
  inicial: boolean;
  frase_padrao: string | null;
  cor: string | null;
  ordem: number;
  ativo: boolean;
}

const EXPLICA_SITUACAO: Record<Situacao, string> = {
  A: "Aberto: o prazo (SLA) corre.",
  P: "Pausado: o prazo para (ex.: aguardando o solicitante).",
  F: "Finalizado: chamado resolvido.",
  C: "Cancelado: encerrado sem solução.",
};

export function StatusCadastro() {
  return (
    <TelaCadastro<StatusItem>
      recurso="status"
      titulo="Status"
      singular="status"
      descricao="A situação diz o que o status faz com o chamado e com o prazo. Só um status pode ser o inicial."
      ordenar={(a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome)}
      colunas={[
        {
          titulo: "Ordem",
          classe: "w-16 text-suave tabular-nums",
          render: (s) => s.ordem,
        },
        {
          titulo: "Status",
          render: (s) => (
            <span className="flex items-center gap-2">
              <SeloStatus
                status={{
                  id: s.id,
                  nome: s.nome,
                  situacao: s.situacao,
                  cor: s.cor,
                }}
              />
              {s.inicial && <Selo cor="marca">inicial</Selo>}
            </span>
          ),
        },
        {
          titulo: "Situação",
          render: (s) => (
            <span className="text-suave">{NOME_SITUACAO[s.situacao]}</span>
          ),
        },
        {
          titulo: "Frase padrão",
          classe: "max-w-xs",
          render: (s) => (
            <span className="line-clamp-1 text-suave">
              {s.frase_padrao ?? "—"}
            </span>
          ),
        },
      ]}
      campos={[
        {
          chave: "nome",
          rotulo: "Nome",
          tipo: "texto",
          max: 50,
          obrigatorio: true,
        },
        {
          chave: "situacao",
          rotulo: "Situação",
          tipo: "selecao",
          obrigatorio: true,
          opcoes: (Object.keys(NOME_SITUACAO) as Situacao[]).map((s) => ({
            valor: s,
            rotulo: NOME_SITUACAO[s],
          })),
        },
        { chave: "ordem", rotulo: "Ordem na lista", tipo: "numero", min: 0 },
        {
          chave: "_explica",
          rotulo: "O que esta situação faz",
          tipo: "proprio",
          render: (_v, _m, todos) => (
            <p className="text-sm text-suave">
              {EXPLICA_SITUACAO[todos.situacao as Situacao]}
            </p>
          ),
          inteiro: true,
        },
        { chave: "cor", rotulo: "Cor", tipo: "cor" },
        {
          chave: "inicial",
          rotulo: "Status inicial",
          tipo: "booleano",
          descricao:
            "Todo chamado novo começa neste status. Precisa ter situação Aberto.",
          inteiro: true,
          visivel: (v) => v.situacao === "A",
        },
        {
          chave: "frase_padrao",
          rotulo: "Frase padrão",
          tipo: "area",
          max: 500,
          placeholder:
            "Texto sugerido ao mudar o chamado para este status (opcional)",
        },
      ]}
      nome={(s) => s.nome}
      textoBusca={(s) =>
        `${s.nome} ${NOME_SITUACAO[s.situacao]} ${s.frase_padrao ?? ""}`
      }
      paraFormulario={(s) => ({
        nome: s?.nome ?? "",
        situacao: s?.situacao ?? "A",
        ordem: String(s?.ordem ?? 0),
        cor: s?.cor ?? "",
        inicial: s?.inicial ?? false,
        frase_padrao: s?.frase_padrao ?? "",
      })}
      paraApi={(v) => ({
        nome: v.nome,
        situacao: v.situacao,
        ordem: numeroOuNulo(v.ordem) ?? 0,
        cor: textoOuNulo(v.cor),
        inicial: v.situacao === "A" && v.inicial === true,
        frase_padrao: textoOuNulo(v.frase_padrao),
      })}
    />
  );
}

/* ===================== Frases prontas ===================== */

interface Frase {
  id: number;
  nome: string;
  texto: string;
  auto_categoria_id: number | null;
  ativo: boolean;
}

interface AutoCategoriaResumo {
  id: number;
  assunto: string;
  ativo: boolean;
}

function useAssuntos() {
  const consulta = useQuery({
    queryKey: ["cadastros", "auto-categorias"],
    queryFn: () => api<AutoCategoria[]>("/auto-categorias"),
  });
  const todos: AutoCategoriaResumo[] = consulta.data ?? [];
  return {
    opcoes: todos.map((a) => ({
      valor: String(a.id),
      rotulo: a.ativo ? a.assunto : `${a.assunto} (inativo)`,
    })),
    nome: (id: number | null) =>
      id ? (todos.find((a) => a.id === id)?.assunto ?? `#${id}`) : null,
  };
}

export function FrasesProntas() {
  const assuntos = useAssuntos();
  return (
    <TelaCadastro<Frase>
      recurso="frases-prontas"
      titulo="Minhas frases prontas"
      singular="frase pronta"
      doUsuario
      apagavel
      descricao="Suas respostas prontas: só você vê e usa. Sem assunto, a frase aparece em todos os chamados. Também dá para criar direto na resposta do chamado."
      colunas={[
        {
          titulo: "Frase",
          render: (f) => (
            <span className="block max-w-xl">
              <span className="block font-medium">{f.nome}</span>
              <span className="line-clamp-1 text-xs text-suave">{f.texto}</span>
            </span>
          ),
        },
        {
          titulo: "Assunto",
          render: (f) =>
            assuntos.nome(f.auto_categoria_id) ? (
              <span className="line-clamp-1 text-xs">
                {assuntos.nome(f.auto_categoria_id)}
              </span>
            ) : (
              <Selo>todos</Selo>
            ),
        },
      ]}
      campos={[
        {
          chave: "nome",
          rotulo: "Título",
          tipo: "texto",
          max: 150,
          obrigatorio: true,
          inteiro: true,
        },
        {
          chave: "auto_categoria_id",
          rotulo: "Só no assunto",
          tipo: "selecao",
          opcoes: assuntos.opcoes,
          vazio: "Todos os assuntos",
          inteiro: true,
        },
        {
          chave: "texto",
          rotulo: "Texto",
          tipo: "area",
          obrigatorio: true,
          linhas: 7,
        },
      ]}
      nome={(f) => f.nome}
      textoBusca={(f) => `${f.nome} ${f.texto}`}
      paraFormulario={(f) => ({
        nome: f?.nome ?? "",
        texto: f?.texto ?? "",
        auto_categoria_id: f?.auto_categoria_id
          ? String(f.auto_categoria_id)
          : "",
      })}
      paraApi={(v) => ({
        nome: v.nome,
        texto: v.texto,
        auto_categoria_id: numeroOuNulo(v.auto_categoria_id),
      })}
    />
  );
}

/* ===================== Unidades ===================== */

interface Unidade {
  id: number;
  codigo: string;
  nome: string;
  marca: string | null;
  email: string | null;
  ativo: boolean;
}

export function Unidades() {
  return (
    <TelaCadastro<Unidade>
      recurso="unidades"
      titulo="Unidades"
      singular="unidade"
      descricao="Lojas e escritórios. O chamado registra a unidade de quem abriu."
      ordenar={(a, b) =>
        a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })
      }
      colunas={[
        {
          titulo: "Código",
          classe: "w-24 font-mono text-xs",
          render: (u) => u.codigo,
        },
        {
          titulo: "Nome",
          render: (u) => <span className="font-medium">{u.nome}</span>,
        },
        {
          titulo: "Marca",
          render: (u) => <span className="text-suave">{u.marca ?? "—"}</span>,
        },
        {
          titulo: "E-mail",
          render: (u) => <span className="text-suave">{u.email ?? "—"}</span>,
        },
      ]}
      campos={[
        {
          chave: "codigo",
          rotulo: "Código",
          tipo: "texto",
          max: 20,
          obrigatorio: true,
          placeholder: "ex.: 001",
        },
        {
          chave: "nome",
          rotulo: "Nome",
          tipo: "texto",
          max: 150,
          obrigatorio: true,
        },
        { chave: "marca", rotulo: "Marca", tipo: "texto", max: 50 },
        {
          chave: "email",
          rotulo: "E-mail",
          tipo: "texto",
          max: 200,
          placeholder: "loja001@shoulder.com.br",
        },
      ]}
      nome={(u) => `${u.codigo} · ${u.nome}`}
      textoBusca={(u) =>
        `${u.codigo} ${u.nome} ${u.marca ?? ""} ${u.email ?? ""}`
      }
      paraFormulario={(u) => ({
        codigo: u?.codigo ?? "",
        nome: u?.nome ?? "",
        marca: u?.marca ?? "",
        email: u?.email ?? "",
      })}
      paraApi={(v) => ({
        codigo: v.codigo,
        nome: v.nome,
        marca: textoOuNulo(v.marca),
        email: textoOuNulo(v.email),
      })}
    />
  );
}

/* ===================== Campos extras ===================== */

interface CampoExtra {
  id: number;
  nome: string;
  tipo: TipoCampo;
  opcoes: string[];
  multipla: boolean;
  obrigatorio: boolean;
  ajuda: string | null;
  mascara: string | null;
  ativo: boolean;
  total_assuntos: number;
}

const NOME_TIPO: Record<TipoCampo, string> = {
  T: "Texto",
  N: "Número",
  D: "Data",
  L: "Lista",
};

export function CamposExtras() {
  return (
    <TelaCadastro<CampoExtra>
      recurso="campos-extras"
      titulo="Campos extras"
      singular="campo extra"
      descricao="Perguntas a mais que o solicitante responde ao abrir um chamado de certos assuntos. Escolha os assuntos em Auto-categorias."
      avisoApagar="O campo sai dos assuntos que o usam. Se algum chamado já tiver resposta nele, não dá para apagar: desative."
      colunas={[
        {
          titulo: "Campo",
          render: (c) => (
            <span className="block">
              <span className="font-medium">{c.nome}</span>
              {c.obrigatorio && <span className="ml-1 text-marca-400">*</span>}
              {c.ajuda && (
                <span className="block line-clamp-1 text-xs text-suave">
                  {c.ajuda}
                </span>
              )}
            </span>
          ),
        },
        {
          titulo: "Tipo",
          render: (c) => (
            <span className="text-suave">
              {NOME_TIPO[c.tipo]}
              {c.tipo === "L" &&
                ` · ${c.opcoes.length} ${c.opcoes.length === 1 ? "opção" : "opções"}${c.multipla ? " · várias" : ""}`}
            </span>
          ),
        },
        {
          titulo: "Assuntos",
          classe: "w-24 tabular-nums",
          render: (c) =>
            c.total_assuntos ? (
              c.total_assuntos
            ) : (
              <span className="text-suave">—</span>
            ),
        },
      ]}
      campos={[
        {
          chave: "nome",
          rotulo: "Pergunta",
          tipo: "texto",
          max: 150,
          obrigatorio: true,
          inteiro: true,
        },
        {
          chave: "tipo",
          rotulo: "Tipo de resposta",
          tipo: "selecao",
          obrigatorio: true,
          opcoes: (Object.keys(NOME_TIPO) as TipoCampo[]).map((t) => ({
            valor: t,
            rotulo: NOME_TIPO[t],
          })),
        },
        {
          chave: "mascara",
          rotulo: "Máscara",
          tipo: "texto",
          max: 50,
          placeholder: "ex.: 000.000.000-00",
          ajuda: "Cada 0 é um dígito.",
          visivel: (v) => v.tipo === "T",
        },
        {
          chave: "opcoes",
          rotulo: "Opções (uma por linha)",
          tipo: "linhas",
          obrigatorio: true,
          visivel: (v) => v.tipo === "L",
        },
        {
          chave: "multipla",
          rotulo: "Aceita várias opções",
          tipo: "booleano",
          visivel: (v) => v.tipo === "L",
        },
        {
          chave: "obrigatorio",
          rotulo: "Resposta obrigatória",
          tipo: "booleano",
        },
        {
          chave: "ajuda",
          rotulo: "Dica para quem preenche",
          tipo: "texto",
          max: 300,
          inteiro: true,
        },
      ]}
      nome={(c) => c.nome}
      textoBusca={(c) => `${c.nome} ${c.ajuda ?? ""} ${c.opcoes.join(" ")}`}
      paraFormulario={(c) => ({
        nome: c?.nome ?? "",
        tipo: c?.tipo ?? "T",
        opcoes: c?.opcoes ?? [],
        multipla: c?.multipla ?? false,
        obrigatorio: c?.obrigatorio ?? false,
        ajuda: c?.ajuda ?? "",
        mascara: c?.mascara ?? "",
      })}
      paraApi={(v) => ({
        nome: v.nome,
        tipo: v.tipo,
        opcoes:
          v.tipo === "L"
            ? (v.opcoes as string[]).map((o) => o.trim()).filter(Boolean)
            : [],
        multipla: v.tipo === "L" && v.multipla === true,
        obrigatorio: v.obrigatorio === true,
        ajuda: textoOuNulo(v.ajuda),
        mascara: v.tipo === "T" ? textoOuNulo(v.mascara) : null,
      })}
    />
  );
}

/* ===================== Auto-categorias ===================== */

interface RefNome {
  id: number;
  nome: string;
}

interface AutoCategoria {
  id: number;
  assunto: string;
  grupo: RefNome;
  tipo_ocorrencia: RefNome;
  categoria: RefNome;
  sub_categoria: RefNome | null;
  tipo: RefNome | null;
  impacto: number;
  urgencia: number;
  exige_aprovacao: boolean;
  permite_fcr: boolean;
  exige_anexo: boolean;
  valor_padrao_hora: string | null;
  descricao: string | null;
  campos_extras_ids: number[];
  aprovadores: RefNome[];
  aprovacao_sequencial: boolean;
  ativo: boolean;
}

/** Quem aprova o assunto, na ordem (busca por nome; sobe/desce quando é em sequência). */
function EscolherAprovadores({
  ids,
  mudar,
  sequencial,
}: {
  ids: number[];
  mudar: (ids: number[]) => void;
  sequencial: boolean;
}) {
  const { data: usuarios = [] } = useUsuarios();
  const [busca, setBusca] = useState("");
  const porId = new Map(usuarios.map((u) => [u.id, u]));
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  // lista sempre à vista: coordenação primeiro, depois equipe e os demais
  const PESO = { A: 0, O: 1, S: 2 } as const;
  const candidatos = usuarios
    .filter((u) => u.ativo && !ids.includes(u.id))
    .filter(
      (u) =>
        !termo ||
        `${u.nome} ${u.email}`.toLocaleLowerCase("pt-BR").includes(termo),
    )
    .sort(
      (a, b) =>
        PESO[a.perfil] - PESO[b.perfil] ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    );
  const PAPEL = {
    A: "Coordenação",
    O: "Atendimento",
    S: "Solicitante",
  } as const;
  const mover = (i: number, d: -1 | 1) => {
    const n = [...ids];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    mudar(n);
  };
  return (
    <div className="flex flex-col gap-2">
      {ids.length === 0 && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          Sem aprovador, o chamado abre normalmente e o operador pede a
          aprovação na mão.
        </p>
      )}
      {ids.map((id, i) => (
        <div
          key={id}
          className="flex items-center gap-2 rounded-xl border border-borda px-3 py-1.5 text-sm"
        >
          {sequencial && (
            <span className="w-4 text-xs font-semibold text-marca-500">
              {i + 1}
            </span>
          )}
          <span className="flex-1 truncate">
            {porId.get(id)?.nome ?? `#${id}`}
          </span>
          {sequencial && (
            <>
              <button
                type="button"
                aria-label="Subir"
                disabled={i === 0}
                onClick={() => mover(i, -1)}
                className="rounded p-1 text-suave hover:text-texto disabled:opacity-30"
              >
                <IconArrowUp size={14} />
              </button>
              <button
                type="button"
                aria-label="Descer"
                disabled={i === ids.length - 1}
                onClick={() => mover(i, 1)}
                className="rounded p-1 text-suave hover:text-texto disabled:opacity-30"
              >
                <IconArrowDown size={14} />
              </button>
            </>
          )}
          <button
            type="button"
            aria-label="Tirar"
            onClick={() => mudar(ids.filter((x) => x !== id))}
            className="rounded p-1 text-suave hover:text-rose-500"
          >
            <IconX size={14} />
          </button>
        </div>
      ))}
      <div className="overflow-hidden rounded-xl border border-borda">
        <input
          value={busca}
          onChange={(e) => setBusca(e.currentTarget.value)}
          placeholder="Escolha abaixo quem aprova (ou busque pelo nome)"
          className="h-9 w-full border-b border-borda bg-superficie px-3 text-sm outline-none"
        />
        <div data-lenis-prevent className="max-h-48 overflow-y-auto p-1">
          {candidatos.length === 0 && (
            <p className="px-3 py-2 text-xs text-suave">Ninguém encontrado.</p>
          )}
          {candidatos.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => {
                mudar([...ids, u.id]);
                setBusca("");
              }}
              className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-left text-sm hover:bg-superficie-2"
            >
              <span className="min-w-0 truncate">
                {u.nome}{" "}
                <span className="text-xs text-suave">· {PAPEL[u.perfil]}</span>
              </span>
              <span className="shrink-0 text-xs font-medium text-marca-500">
                + Adicionar
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

const NIVEIS = [
  { valor: "1", rotulo: "Baixa" },
  { valor: "2", rotulo: "Média" },
  { valor: "3", rotulo: "Alta" },
];

/** Prioridade que sai da matriz Impacto × Urgência (mostrada enquanto edita). */
function PrioridadeCalculada({
  impacto,
  urgencia,
}: {
  impacto: string;
  urgencia: string;
}) {
  const { data } = useQuery({
    queryKey: ["prioridade", impacto, urgencia],
    queryFn: () =>
      api<PrioridadeRef>("/prioridades/calcular", {
        params: { impacto, urgencia },
      }),
    enabled: !!impacto && !!urgencia,
  });
  return (
    <div className="flex h-10 items-center gap-2 rounded-xl border border-dashed border-borda px-3 text-sm">
      {data ? (
        <SeloPrioridade prioridade={data} />
      ) : (
        <span className="text-suave">—</span>
      )}
    </div>
  );
}

/** Escolher e ordenar os campos extras do assunto. */
function EscolherCampos({
  ids,
  mudar,
}: {
  ids: number[];
  mudar: (ids: number[]) => void;
}) {
  const { data: campos = [] } = useQuery({
    queryKey: ["cadastros", "campos-extras"],
    queryFn: () => api<CampoExtra[]>("/campos-extras"),
  });
  const porId = new Map(campos.map((c) => [c.id, c]));
  const disponiveis = campos.filter((c) => c.ativo && !ids.includes(c.id));
  const mover = (i: number, d: -1 | 1) => {
    const novo = [...ids];
    [novo[i], novo[i + d]] = [novo[i + d], novo[i]];
    mudar(novo);
  };
  return (
    <div className="flex flex-col gap-2">
      {ids.length === 0 ? (
        <p className="rounded-xl border border-dashed border-borda px-3 py-3 text-center text-xs text-suave">
          Nenhum campo extra: só a descrição é pedida.
        </p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {ids.map((id, i) => {
            const c = porId.get(id);
            return (
              <li
                key={id}
                className="flex items-center gap-2 rounded-xl border border-borda bg-superficie-2/50 px-3 py-2 text-sm"
              >
                <span className="w-5 text-xs text-suave tabular-nums">
                  {i + 1}.
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {c?.nome ?? `#${id}`}
                  {c?.obrigatorio && (
                    <span className="ml-0.5 text-marca-400">*</span>
                  )}
                  <span className="ml-2 text-xs text-suave">
                    {c ? NOME_TIPO[c.tipo] : ""}
                  </span>
                  {c && !c.ativo && (
                    <span className="ml-2 text-xs text-amber-600 dark:text-amber-400">
                      (inativo: não aparece)
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  aria-label="Subir"
                  disabled={i === 0}
                  onClick={() => mover(i, -1)}
                  className="rounded-md p-1 text-suave hover:bg-superficie hover:text-texto disabled:opacity-30"
                >
                  <IconArrowUp size={14} />
                </button>
                <button
                  type="button"
                  aria-label="Descer"
                  disabled={i === ids.length - 1}
                  onClick={() => mover(i, 1)}
                  className="rounded-md p-1 text-suave hover:bg-superficie hover:text-texto disabled:opacity-30"
                >
                  <IconArrowDown size={14} />
                </button>
                <button
                  type="button"
                  aria-label={`Tirar ${c?.nome ?? id}`}
                  onClick={() => mudar(ids.filter((x) => x !== id))}
                  className="rounded-md p-1 text-suave hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <IconX size={14} />
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {disponiveis.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-suave">
          <IconPlus size={14} />
          <select
            value=""
            onChange={(e) =>
              e.currentTarget.value &&
              mudar([...ids, Number(e.currentTarget.value)])
            }
            className="h-8 flex-1 cursor-pointer rounded-lg border border-borda bg-superficie px-2 text-xs text-texto outline-none focus:border-marca-500/70"
            aria-label="Adicionar campo extra"
          >
            <option value="">Adicionar campo extra…</option>
            {disponiveis.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome} ({NOME_TIPO[c.tipo]})
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

export function AutoCategorias() {
  const grupos = useOpcoes("grupos");
  const categorias = useOpcoes("categorias");
  const ocorrencias = useOpcoes("tipos-ocorrencia");
  const tipos = useOpcoes("tipos");
  const subs = useQuery({
    queryKey: ["cadastros", "sub-categorias"],
    queryFn: () => api<SubCategoria[]>("/sub-categorias"),
  });
  const [grupo, setGrupo] = useState("");

  const subsDa = (categoriaId: Valores[string]) =>
    (subs.data ?? [])
      .filter((s) => String(s.categoria_id) === categoriaId)
      .map((s) => ({
        valor: String(s.id),
        rotulo: s.ativo ? s.nome : `${s.nome} (inativo)`,
      }));

  return (
    <TelaCadastro<AutoCategoria>
      recurso="auto-categorias"
      titulo="Auto-categorias"
      singular="auto-categoria"
      descricao="Os assuntos que o solicitante escolhe ao abrir um chamado. Cada um já define equipe, classificação, prioridade, orientação e campos extras."
      avisoApagar="Se algum chamado já foi aberto com este assunto, não dá para apagar: desative para tirar do catálogo."
      largo
      colunas={[
        {
          titulo: "Assunto",
          render: (a) => (
            <span className="block max-w-lg">
              <span className="block font-medium">{a.assunto}</span>
              <span className="flex flex-wrap items-center gap-x-2 text-xs text-suave">
                {a.tipo_ocorrencia.nome}
                {a.campos_extras_ids.length > 0 && (
                  <span>· {a.campos_extras_ids.length} campo(s) extra(s)</span>
                )}
                {a.exige_anexo && (
                  <span className="inline-flex items-center gap-0.5">
                    · <IconPaperclip size={12} /> anexo obrigatório
                  </span>
                )}
                {a.exige_aprovacao && (
                  <span>
                    · aprovação
                    {a.aprovadores.length > 0 &&
                      `: ${a.aprovadores.map((x) => x.nome).join(", ")}`}
                  </span>
                )}
              </span>
            </span>
          ),
        },
        {
          titulo: "Equipe",
          render: (a) => (
            <span className="whitespace-nowrap text-suave">{a.grupo.nome}</span>
          ),
        },
        {
          titulo: "Impacto × Urgência",
          render: (a) => (
            <span className="whitespace-nowrap text-suave">
              {NIVEIS[a.impacto - 1]?.rotulo} × {NIVEIS[a.urgencia - 1]?.rotulo}
            </span>
          ),
        },
      ]}
      filtrosExtras={{
        render: () => (
          <Selecao
            compacto
            aria-label="Equipe"
            value={grupo}
            onChange={(e) => setGrupo(e.currentTarget.value)}
            vazio="Todas as equipes"
            opcoes={grupos.opcoes}
          />
        ),
        aplicar: (itens) =>
          grupo ? itens.filter((a) => String(a.grupo.id) === grupo) : itens,
      }}
      campos={[
        {
          chave: "assunto",
          rotulo: "Assunto",
          tipo: "texto",
          max: 300,
          obrigatorio: true,
          inteiro: true,
          placeholder: "TI - PAROU DE FUNCIONAR - CAIXAS ON-LINE",
          ajuda:
            "Use “ - ” para separar os níveis: é assim que o modo Blocos monta a navegação.",
        },
        {
          chave: "grupo_id",
          rotulo: "Equipe que atende",
          tipo: "selecao",
          opcoes: grupos.opcoes,
          obrigatorio: true,
        },
        {
          chave: "tipo_ocorrencia_id",
          rotulo: "Tipo de ocorrência",
          tipo: "selecao",
          opcoes: ocorrencias.opcoes,
          obrigatorio: true,
        },
        {
          chave: "categoria_id",
          rotulo: "Categoria",
          tipo: "selecao",
          opcoes: categorias.opcoes,
          obrigatorio: true,
        },
        {
          chave: "sub_categoria_id",
          rotulo: "Sub-categoria",
          tipo: "proprio",
          render: (valor, mudar, todos) => {
            const opcoes = subsDa(todos.categoria_id);
            return (
              <Selecao
                aria-label="Sub-categoria"
                value={
                  opcoes.some((o) => o.valor === valor) ? (valor as string) : ""
                }
                onChange={(e) => mudar(e.currentTarget.value)}
                vazio={
                  opcoes.length
                    ? "Nenhuma"
                    : "A categoria não tem sub-categorias"
                }
                opcoes={opcoes}
                disabled={!opcoes.length}
              />
            );
          },
        },
        {
          chave: "tipo_id",
          rotulo: "Tipo",
          tipo: "selecao",
          opcoes: tipos.opcoes,
          vazio: "Nenhum",
        },
        {
          chave: "valor_padrao_hora",
          rotulo: "Valor da hora (R$)",
          tipo: "numero",
          min: 0,
          passo: 0.01,
        },
        {
          chave: "impacto",
          rotulo: "Impacto",
          tipo: "selecao",
          opcoes: NIVEIS,
          obrigatorio: true,
        },
        {
          chave: "urgencia",
          rotulo: "Urgência",
          tipo: "selecao",
          opcoes: NIVEIS,
          obrigatorio: true,
        },
        {
          chave: "_prioridade",
          rotulo: "Prioridade resultante",
          tipo: "proprio",
          render: (_v, _m, todos) => (
            <PrioridadeCalculada
              impacto={todos.impacto as string}
              urgencia={todos.urgencia as string}
            />
          ),
        },
        {
          chave: "descricao",
          rotulo: "Orientação ao solicitante",
          tipo: "area",
          placeholder:
            "Aparece ao escolher o assunto. Ex.: Informe o número do caixa e, se possível, envie um print do erro.",
        },
        {
          chave: "campos_extras_ids",
          rotulo: "Campos extras (na ordem em que aparecem)",
          tipo: "proprio",
          render: (valor, mudar) => (
            <EscolherCampos ids={(valor as number[]) ?? []} mudar={mudar} />
          ),
          inteiro: true,
        },
        {
          chave: "exige_anexo",
          rotulo: "Anexo obrigatório",
          tipo: "booleano",
          descricao: "O solicitante precisa anexar um arquivo para abrir.",
        },
        {
          chave: "permite_fcr",
          rotulo: "Permite resolver no 1º contato",
          tipo: "booleano",
          descricao: "O operador pode abrir já finalizado (FCR).",
        },
        {
          chave: "exige_aprovacao",
          rotulo: "Exige aprovação",
          tipo: "booleano",
          descricao:
            "O chamado abre em “Aguardando Aprovação” e as pessoas abaixo são avisadas.",
        },
        {
          chave: "aprovadores_ids",
          rotulo: "Quem aprova",
          tipo: "proprio",
          inteiro: true,
          visivel: (v) => v.exige_aprovacao === true,
          render: (valor, mudar, todos) => (
            <EscolherAprovadores
              ids={(valor as number[]) ?? []}
              mudar={mudar}
              sequencial={todos.aprovacao_sequencial === true}
            />
          ),
        },
        {
          chave: "aprovacao_sequencial",
          rotulo: "Um de cada vez, nesta ordem",
          tipo: "booleano",
          visivel: (v) => v.exige_aprovacao === true,
          descricao: "Desligado: todos recebem o pedido ao mesmo tempo.",
        },
      ]}
      nome={(a) => a.assunto}
      textoBusca={(a) =>
        `${a.assunto} ${a.grupo.nome} ${a.categoria.nome} ${a.descricao ?? ""}`
      }
      paraFormulario={(a) => ({
        assunto: a?.assunto ?? "",
        grupo_id: a ? String(a.grupo.id) : grupo,
        tipo_ocorrencia_id: a ? String(a.tipo_ocorrencia.id) : "",
        categoria_id: a ? String(a.categoria.id) : "",
        sub_categoria_id: a?.sub_categoria ? String(a.sub_categoria.id) : "",
        tipo_id: a?.tipo ? String(a.tipo.id) : "",
        impacto: String(a?.impacto ?? 1),
        urgencia: String(a?.urgencia ?? 1),
        valor_padrao_hora: a?.valor_padrao_hora ?? "",
        descricao: a?.descricao ?? "",
        campos_extras_ids: a?.campos_extras_ids ?? [],
        exige_anexo: a?.exige_anexo ?? false,
        permite_fcr: a?.permite_fcr ?? true,
        exige_aprovacao: a?.exige_aprovacao ?? false,
        aprovadores_ids: a?.aprovadores.map((x) => x.id) ?? [],
        aprovacao_sequencial: a?.aprovacao_sequencial ?? false,
      })}
      paraApi={(v) => {
        const sub = numeroOuNulo(v.sub_categoria_id);
        const subValida =
          sub !== null &&
          subsDa(v.categoria_id).some((o) => o.valor === String(sub))
            ? sub
            : null;
        return {
          assunto: v.assunto,
          grupo_id: Number(v.grupo_id),
          tipo_ocorrencia_id: Number(v.tipo_ocorrencia_id),
          categoria_id: Number(v.categoria_id),
          sub_categoria_id: subValida,
          tipo_id: numeroOuNulo(v.tipo_id),
          impacto: Number(v.impacto),
          urgencia: Number(v.urgencia),
          valor_padrao_hora: numeroOuNulo(v.valor_padrao_hora),
          descricao: textoOuNulo(v.descricao),
          campos_extras_ids: v.campos_extras_ids,
          exige_anexo: v.exige_anexo === true,
          permite_fcr: v.permite_fcr === true,
          exige_aprovacao: v.exige_aprovacao === true,
          aprovadores_ids: v.aprovadores_ids as number[],
          aprovacao_sequencial: v.aprovacao_sequencial === true,
        };
      }}
    />
  );
}

/* ===================== Setores e grupos (áreas) ===================== */

interface Setor {
  id: number;
  nome: string;
  descricao: string | null;
  icone: string | null;
  ordem: number;
  ativo: boolean;
  total_areas: number;
}

function EscolherIcone({
  valor,
  aoMudar,
}: {
  valor: string;
  aoMudar: (v: string) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Ícone" className="flex flex-wrap gap-2">
      {Object.entries(ICONES_SETOR).map(([chave, { rotulo }]) => (
        <button
          key={chave}
          type="button"
          role="radio"
          aria-checked={valor === chave}
          title={rotulo}
          onClick={() => aoMudar(valor === chave ? "" : chave)}
          className={
            valor === chave
              ? "flex size-11 items-center justify-center rounded-xl border border-marca-500/70 bg-marca-500/10 text-marca-500"
              : "flex size-11 items-center justify-center rounded-xl border border-borda text-suave transition-colors hover:border-borda-forte hover:text-texto"
          }
        >
          <IconeSetor nome={chave} size={20} />
        </button>
      ))}
    </div>
  );
}

export function Setores() {
  return (
    <TelaCadastro<Setor>
      recurso="setores"
      titulo="Setores"
      singular="setor"
      descricao="Primeiro passo do Criar Chamado: o solicitante escolhe o setor (TI, Fiscal…), depois a área que resolve e por fim o assunto. As áreas são os grupos."
      ordenar={(a, b) =>
        a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR")
      }
      avisoApagar="As áreas deste setor ficam sem setor (aparecem em “Outros” no Criar Chamado)."
      colunas={[
        {
          titulo: "Setor",
          render: (s) => (
            <span className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-marca-500/10 text-marca-500">
                <IconeSetor nome={s.icone} size={18} />
              </span>
              <span className="min-w-0">
                <span className="block font-medium">{s.nome}</span>
                {s.descricao && (
                  <span className="block truncate text-xs text-suave">
                    {s.descricao}
                  </span>
                )}
              </span>
            </span>
          ),
        },
        {
          titulo: "Áreas",
          classe: "w-24",
          render: (s) => <span className="text-suave">{s.total_areas}</span>,
        },
        {
          titulo: "Ordem",
          classe: "w-20",
          render: (s) => <span className="text-suave">{s.ordem}</span>,
        },
      ]}
      campos={[
        {
          chave: "nome",
          rotulo: "Nome",
          tipo: "texto",
          max: 100,
          obrigatorio: true,
          placeholder: "ex.: TI",
        },
        {
          chave: "ordem",
          rotulo: "Ordem",
          tipo: "numero",
          min: 0,
          ajuda: "Menor aparece primeiro.",
        },
        {
          chave: "descricao",
          rotulo: "O que resolve",
          tipo: "area",
          max: 300,
          linhas: 2,
          placeholder: "ex.: Computadores, sistemas, redes, acessos e dados.",
        },
        {
          chave: "icone",
          rotulo: "Ícone",
          tipo: "proprio",
          inteiro: true,
          render: (v, mudar) => (
            <EscolherIcone valor={String(v ?? "")} aoMudar={mudar} />
          ),
        },
      ]}
      nome={(s) => s.nome}
      textoBusca={(s) => `${s.nome} ${s.descricao ?? ""}`}
      paraFormulario={(s) => ({
        nome: s?.nome ?? "",
        ordem: String(s?.ordem ?? 0),
        descricao: s?.descricao ?? "",
        icone: s?.icone ?? "",
      })}
      paraApi={(v) => ({
        nome: v.nome,
        ordem: numeroOuNulo(v.ordem) ?? 0,
        descricao: textoOuNulo(v.descricao),
        icone: textoOuNulo(v.icone),
      })}
    />
  );
}

interface GrupoArea {
  id: number;
  nome: string;
  setor_id: number | null;
  setor_nome: string | null;
  descricao: string | null;
  icone: string | null;
  ativo: boolean;
}

export function Grupos() {
  const setores = useOpcoes("setores");
  const [setor, setSetor] = useState("");
  return (
    <TelaCadastro<GrupoArea>
      recurso="grupos"
      titulo="Grupos (áreas)"
      singular="grupo"
      descricao="As equipes que atendem. No Criar Chamado aparecem como as áreas de cada setor, com o texto “o que resolve”."
      colunas={[
        {
          titulo: "Nome",
          render: (g) => (
            <span className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-marca-500/10 text-marca-500">
                <IconeEquipe nome={g.icone} size={18} />
              </span>
              <span className="min-w-0">
                <span className="block font-medium">{g.nome}</span>
                {g.descricao && (
                  <span className="block truncate text-xs text-suave">
                    {g.descricao}
                  </span>
                )}
              </span>
            </span>
          ),
        },
        {
          titulo: "Setor",
          classe: "w-44",
          render: (g) =>
            g.setor_nome ? (
              <Selo cor="marca">{g.setor_nome}</Selo>
            ) : (
              <span className="text-suave">Sem setor</span>
            ),
        },
      ]}
      campos={[
        {
          chave: "nome",
          rotulo: "Nome",
          tipo: "texto",
          max: 100,
          obrigatorio: true,
        },
        {
          chave: "setor_id",
          rotulo: "Setor",
          tipo: "selecao",
          opcoes: setores.opcoes,
          vazio: "Sem setor (aparece em “Outros”)",
        },
        {
          chave: "descricao",
          rotulo: "O que resolve",
          tipo: "area",
          max: 300,
          linhas: 2,
          inteiro: true,
          placeholder: "ex.: BI, BPM, relatórios e integração de dados.",
        },
        {
          chave: "icone",
          rotulo: "Imagem da equipe",
          tipo: "proprio",
          inteiro: true,
          render: (v, mudar) => (
            <EscolherIcone valor={String(v ?? "")} aoMudar={mudar} />
          ),
        },
      ]}
      filtrosExtras={{
        render: () => (
          <Selecao
            compacto
            aria-label="Setor"
            value={setor}
            onChange={(e) => setSetor(e.currentTarget.value)}
            vazio="Todos os setores"
            opcoes={[...setores.opcoes, { valor: "sem", rotulo: "Sem setor" }]}
          />
        ),
        aplicar: (itens) =>
          setor === "sem"
            ? itens.filter((g) => g.setor_id === null)
            : setor
              ? itens.filter((g) => String(g.setor_id) === setor)
              : itens,
      }}
      nome={(g) => g.nome}
      textoBusca={(g) => `${g.nome} ${g.setor_nome ?? ""} ${g.descricao ?? ""}`}
      paraFormulario={(g) => ({
        nome: g?.nome ?? "",
        setor_id: g?.setor_id
          ? String(g.setor_id)
          : setor && setor !== "sem"
            ? setor
            : "",
        descricao: g?.descricao ?? "",
        icone: g?.icone ?? "",
      })}
      paraApi={(v) => ({
        nome: v.nome,
        setor_id: numeroOuNulo(v.setor_id),
        descricao: textoOuNulo(v.descricao),
        icone: textoOuNulo(v.icone),
      })}
    />
  );
}
