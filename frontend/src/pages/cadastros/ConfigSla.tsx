/**
 * Configuração do SLA: prazos por prioridade, expediente da semana e feriados.
 * Todos veem; só o administrador altera.
 */
import {
  IconCalendarOff,
  IconDeviceFloppy,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";

import { api } from "@/api/client";
import type { DiaExpediente, Feriado, SlaPrazo } from "@/api/tipos";
import { useUsuario } from "@/auth/UsuarioContexto";
import {
  Bloco,
  Cartao,
  Carregando,
  ErroCarregar,
  Pagina,
} from "@/components/Pagina";
import { duracao } from "@/pages/chamados/sla";
import { useAvisos } from "@/ui/Avisos";
import { Botao, BotaoIcone } from "@/ui/Botao";
import { cn } from "@/ui/cn";
import { Interruptor, Segmentado } from "@/ui/Controles";
import { DURACAO, EASE_ENTRADA, EASE_SAIDA } from "@/ui/movimento";
import { Entrada } from "@/ui/Selecao";

const CHAVE = ["cadastros", "sla"] as const;

function useSalvar<T>(fn: (dados: T) => Promise<unknown>, sucesso: string) {
  const avisar = useAvisos();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: CHAVE });
      // os chamados mostram o SLA calculado: atualiza também
      await queryClient.invalidateQueries({ queryKey: ["chamados"] });
      avisar({ tipo: "sucesso", mensagem: sucesso });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível salvar",
        mensagem: e.message,
      }),
  });
}

function Secao({
  titulo,
  descricao,
  acao,
  children,
}: {
  titulo: string;
  descricao: ReactNode;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Cartao>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-borda px-5 py-4">
        <div>
          <h2 className="font-semibold">{titulo}</h2>
          <p className="mt-0.5 text-sm text-suave">{descricao}</p>
        </div>
        {acao}
      </div>
      {children}
    </Cartao>
  );
}

/* ---------------------------------------------------------------------------
   Prazos por prioridade
   --------------------------------------------------------------------------- */

/** Horas + minutos num campo só de cada (mais fácil que digitar minutos). */
function CampoTempo({
  rotulo,
  minutos,
  aoMudar,
  desabilitado,
}: {
  rotulo: string;
  minutos: number;
  aoMudar: (m: number) => void;
  desabilitado: boolean;
}) {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  const classe =
    "h-9 w-14 rounded-lg border border-borda bg-superficie px-2 text-right text-sm tabular-nums outline-none focus:border-marca-500/60 disabled:opacity-60";
  return (
    <div
      className="flex items-center gap-1 text-xs text-suave"
      role="group"
      aria-label={rotulo}
    >
      <input
        type="number"
        min={0}
        max={999}
        value={h}
        disabled={desabilitado}
        aria-label={`${rotulo}: horas`}
        className={classe}
        onChange={(e) =>
          aoMudar(Math.max(0, Number(e.currentTarget.value)) * 60 + m)
        }
      />
      h
      <input
        type="number"
        min={0}
        max={59}
        step={5}
        value={m}
        disabled={desabilitado}
        aria-label={`${rotulo}: minutos`}
        className={classe}
        onChange={(e) =>
          aoMudar(
            h * 60 + Math.min(59, Math.max(0, Number(e.currentTarget.value))),
          )
        }
      />
      min
    </div>
  );
}

function LinhaPrazo({
  sla,
  podeAlterar,
}: {
  sla: SlaPrazo;
  podeAlterar: boolean;
}) {
  const [minutos, setMinutos] = useState(sla.minutos);
  useEffect(() => setMinutos(sla.minutos), [sla]);
  const mudou = minutos !== sla.minutos;
  const salvar = useSalvar(
    () => api(`/sla/${sla.id}`, { metodo: "PATCH", corpo: { minutos } }),
    `Prazo da prioridade ${sla.prioridade.nome} salvo.`,
  );

  return (
    <tr className="border-b border-borda last:border-0">
      <td className="py-3 pr-4 pl-5">
        <span className="flex items-center gap-2 font-medium">
          <span
            className="size-2.5 rounded-full"
            style={{
              background: sla.prioridade.cor ?? "var(--color-marca-500)",
            }}
            aria-hidden
          />
          {sla.prioridade.nome}
        </span>
      </td>
      <td className="py-3 pr-4">
        <CampoTempo
          rotulo={`Prazo da prioridade ${sla.prioridade.nome}`}
          minutos={minutos}
          aoMudar={setMinutos}
          desabilitado={!podeAlterar}
        />
      </td>
      <td className="py-3 pr-5 text-right">
        {mudou ? (
          minutos < 1 ? (
            <span className="text-xs text-red-600 dark:text-red-400">
              Informe pelo menos 1 minuto
            </span>
          ) : (
            <span className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMinutos(sla.minutos)}
                className="text-xs text-suave hover:text-texto"
              >
                Desfazer
              </button>
              <Botao
                tamanho="sm"
                icone={<IconDeviceFloppy size={14} />}
                carregando={salvar.isPending}
                onClick={() => salvar.mutate(undefined)}
              >
                Salvar
              </Botao>
            </span>
          )
        ) : (
          <span className="text-xs text-suave">{duracao(minutos)} úteis</span>
        )}
      </td>
    </tr>
  );
}

function Prazos({ podeAlterar }: { podeAlterar: boolean }) {
  const lista = useQuery({
    queryKey: [...CHAVE, "prazos"],
    queryFn: () => api<SlaPrazo[]>("/sla"),
  });
  return (
    <Secao
      titulo="Prazo por prioridade"
      descricao="Tempo útil (dentro do expediente) para resolver o chamado, da abertura até a solução. Vale para chamados novos e para os que mudarem de prioridade."
    >
      {lista.isPending ? (
        <Carregando />
      ) : lista.isError ? (
        <div className="p-5">
          <ErroCarregar erro={lista.error} />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-borda text-left text-xs text-suave">
                <th className="py-2.5 pr-4 pl-5 font-medium">Prioridade</th>
                <th className="py-2.5 pr-4 font-medium">Prazo para resolver</th>
                <th className="py-2.5 pr-5">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.data.map((s) => (
                <LinhaPrazo key={s.id} sla={s} podeAlterar={podeAlterar} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Secao>
  );
}

/* ---------------------------------------------------------------------------
   Expediente
   --------------------------------------------------------------------------- */

function horasDoDia(d: DiaExpediente): number {
  const [hi, mi] = d.inicio.split(":").map(Number);
  const [hf, mf] = d.fim.split(":").map(Number);
  return hf * 60 + mf - (hi * 60 + mi);
}

function Expediente({ podeAlterar }: { podeAlterar: boolean }) {
  const consulta = useQuery({
    queryKey: [...CHAVE, "expediente"],
    queryFn: () => api<DiaExpediente[]>("/expediente"),
  });
  const [dias, setDias] = useState<DiaExpediente[]>([]);
  useEffect(() => {
    if (consulta.data) setDias(consulta.data);
  }, [consulta.data]);
  const salvar = useSalvar(
    () => api("/expediente", { metodo: "PUT", corpo: dias }),
    "Expediente salvo.",
  );

  const mudou = JSON.stringify(dias) !== JSON.stringify(consulta.data ?? []);
  const erro = dias.find((d) => d.aberto && horasDoDia(d) <= 0);
  const mudar = (i: number, campos: Partial<DiaExpediente>) =>
    setDias((atual) =>
      atual.map((d, j) => (j === i ? { ...d, ...campos } : d)),
    );
  const totalSemana = dias
    .filter((d) => d.aberto)
    .reduce((s, d) => s + Math.max(0, horasDoDia(d)), 0);

  return (
    <Secao
      titulo="Expediente"
      descricao="Horário de Brasília. Fora dele, e nos feriados, o prazo não corre."
      acao={
        podeAlterar && (
          <Botao
            tamanho="sm"
            icone={<IconDeviceFloppy size={14} />}
            disabled={!mudou || !!erro}
            carregando={salvar.isPending}
            onClick={() => salvar.mutate(undefined)}
          >
            Salvar expediente
          </Botao>
        )
      }
    >
      {consulta.isPending ? (
        <Carregando />
      ) : (
        <>
          <ul className="divide-y divide-borda">
            {dias.map((d, i) => (
              <li
                key={d.dia_semana}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-2.5"
              >
                <Interruptor
                  ligado={d.aberto}
                  aoMudar={(v) => mudar(i, { aberto: v })}
                  rotulo={`Expediente na ${d.nome}`}
                  desabilitado={!podeAlterar}
                />
                <span
                  className={cn(
                    "w-20 text-sm font-medium",
                    !d.aberto && "text-suave",
                  )}
                >
                  {d.nome}
                </span>
                {d.aberto ? (
                  <span className="flex items-center gap-2 text-sm text-suave">
                    <input
                      type="time"
                      value={d.inicio}
                      disabled={!podeAlterar}
                      aria-label={`${d.nome}: início`}
                      onChange={(e) =>
                        mudar(i, { inicio: e.currentTarget.value })
                      }
                      className="h-9 rounded-lg border border-borda bg-superficie px-2 text-sm text-texto [color-scheme:inherit] outline-none focus:border-marca-500/60"
                    />
                    até
                    <input
                      type="time"
                      value={d.fim}
                      disabled={!podeAlterar}
                      aria-label={`${d.nome}: fim`}
                      onChange={(e) => mudar(i, { fim: e.currentTarget.value })}
                      className="h-9 rounded-lg border border-borda bg-superficie px-2 text-sm text-texto [color-scheme:inherit] outline-none focus:border-marca-500/60"
                    />
                    <span
                      className={cn(
                        "text-xs",
                        horasDoDia(d) <= 0 && "text-red-600 dark:text-red-400",
                      )}
                    >
                      {horasDoDia(d) > 0
                        ? duracao(horasDoDia(d))
                        : "fim antes do início"}
                    </span>
                  </span>
                ) : (
                  <span className="text-sm text-suave">Sem expediente</span>
                )}
              </li>
            ))}
          </ul>
          <p className="border-t border-borda px-5 py-3 text-xs text-suave">
            {totalSemana > 0
              ? `${duracao(totalSemana)} úteis por semana.`
              : "Sem nenhum dia marcado o prazo conta direto, 24 horas por dia."}
          </p>
        </>
      )}
    </Secao>
  );
}

/* ---------------------------------------------------------------------------
   Feriados
   --------------------------------------------------------------------------- */

const SEMANA = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  timeZone: "UTC",
});
const DIA = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});

function Feriados({ podeAlterar }: { podeAlterar: boolean }) {
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState(String(anoAtual));
  const consulta = useQuery({
    queryKey: [...CHAVE, "feriados", ano],
    queryFn: () => api<Feriado[]>("/feriados", { params: { ano } }),
  });
  const [data, setData] = useState("");
  const [nome, setNome] = useState("");
  const criar = useSalvar(
    () =>
      api("/feriados", { metodo: "POST", corpo: { data, nome: nome.trim() } }),
    "Feriado incluído.",
  );
  const remover = useSalvar(
    (id: number) => api(`/feriados/${id}`, { metodo: "DELETE" }),
    "Feriado removido.",
  );

  function aoIncluir(e: FormEvent) {
    e.preventDefault();
    if (!data || !nome.trim()) return;
    criar.mutate(undefined, {
      onSuccess: () => {
        setNome("");
        setData("");
        if (data.slice(0, 4) !== ano) setAno(data.slice(0, 4));
      },
    });
  }

  return (
    <Secao
      titulo="Feriados"
      descricao="Dias sem expediente. Os nacionais já vêm cadastrados; inclua os estaduais, municipais e recessos."
      acao={
        <Segmentado
          rotulo="Ano"
          valor={ano}
          aoMudar={setAno}
          opcoes={[anoAtual, anoAtual + 1].map((a) => ({
            valor: String(a),
            rotulo: String(a),
          }))}
        />
      }
    >
      {podeAlterar && (
        <form
          onSubmit={aoIncluir}
          className="flex flex-wrap items-end gap-3 border-b border-borda bg-superficie-2/40 px-5 py-4"
        >
          <Entrada
            rotulo="Data"
            type="date"
            required
            value={data}
            onChange={(e) => setData(e.currentTarget.value)}
            className="w-44"
          />
          <Entrada
            rotulo="Nome"
            required
            maxLength={100}
            value={nome}
            onChange={(e) => setNome(e.currentTarget.value)}
            placeholder="Ex.: Aniversário de São Paulo"
            className="min-w-56 flex-1"
          />
          <Botao
            type="submit"
            icone={<IconPlus size={15} />}
            carregando={criar.isPending}
            disabled={!data || !nome.trim()}
          >
            Incluir
          </Botao>
        </form>
      )}
      {consulta.isPending ? (
        <Carregando />
      ) : consulta.data && consulta.data.length > 0 ? (
        <ul className="divide-y divide-borda">
          <AnimatePresence initial={false}>
            {consulta.data.map((f) => {
              const d = new Date(`${f.data}T00:00:00Z`);
              const fimDeSemana = d.getUTCDay() === 0 || d.getUTCDay() === 6;
              return (
                <motion.li
                  key={f.id}
                  layout="position"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: { duration: DURACAO.base, ease: EASE_SAIDA },
                  }}
                  exit={{
                    opacity: 0,
                    transition: { duration: DURACAO.micro, ease: EASE_ENTRADA },
                  }}
                  className="flex items-center gap-4 px-5 py-2.5"
                >
                  <span className="w-24 shrink-0 text-sm font-medium tabular-nums">
                    {DIA.format(d)}
                  </span>
                  <span className="w-10 shrink-0 text-xs text-suave capitalize">
                    {SEMANA.format(d).replace(".", "")}
                  </span>
                  <span className="flex-1 truncate text-sm">
                    {f.nome}
                    {fimDeSemana && (
                      <span className="ml-2 text-xs text-suave">
                        (cai no fim de semana)
                      </span>
                    )}
                  </span>
                  {podeAlterar && (
                    <BotaoIcone
                      rotulo={`Remover ${f.nome}`}
                      onClick={() => remover.mutate(f.id)}
                      className="size-8"
                    >
                      <IconTrash size={15} />
                    </BotaoIcone>
                  )}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      ) : (
        <p className="flex items-center justify-center gap-2 px-5 py-8 text-sm text-suave">
          <IconCalendarOff size={16} /> Nenhum feriado em {ano}.
        </p>
      )}
    </Secao>
  );
}

export function ConfigSla() {
  const { usuario } = useUsuario();
  const podeAlterar = usuario?.perfil === "A";
  return (
    <Pagina
      titulo="SLA"
      descricao={
        <>
          Prazo para resolver cada chamado, da abertura até a solução. Status{" "}
          <strong className="font-medium">pausados</strong> (aguardando cliente,
          terceiro…) param a contagem.
          {!podeAlterar && " Só administradores alteram."}
        </>
      }
    >
      <Bloco>
        <Prazos podeAlterar={podeAlterar} />
      </Bloco>
      <Bloco className="grid items-start gap-6 xl:grid-cols-2">
        <Expediente podeAlterar={podeAlterar} />
        <Feriados podeAlterar={podeAlterar} />
      </Bloco>
    </Pagina>
  );
}
