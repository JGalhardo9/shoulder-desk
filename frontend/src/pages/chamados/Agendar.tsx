/**
 * Agendar (ou remarcar / desmarcar) o atendimento de um chamado.
 * Fica registrado na conversa; por padrão avisa o solicitante e muda o status
 * para "Agendamento" (o que pausa o SLA).
 */
import {
  IconCalendarEvent,
  IconCalendarOff,
  IconClock,
} from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { api } from "@/api/client";
import type { ChamadoDetalhe } from "@/api/tipos";
import { useAtualizarChamado } from "@/pages/chamados/comum";
import { useAvisos } from "@/ui/Avisos";
import { Botao } from "@/ui/Botao";
import { Campo } from "@/ui/Campo";
import { cn } from "@/ui/cn";
import { Interruptor } from "@/ui/Controles";
import { Modal } from "@/ui/Modal";

const DURACOES = [
  { rotulo: "30 min", min: 30 },
  { rotulo: "1 h", min: 60 },
  { rotulo: "2 h", min: 120 },
  { rotulo: "Sem fim", min: 0 },
];

const doisDigitos = (n: number) => String(n).padStart(2, "0");
const paraData = (d: Date) =>
  `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
const paraHora = (d: Date) =>
  `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;

function somarMinutos(hora: string, min: number): string {
  const [h, m] = hora.split(":").map(Number);
  const total = Math.min(h * 60 + m + min, 23 * 60 + 59);
  return `${doisDigitos(Math.floor(total / 60))}:${doisDigitos(total % 60)}`;
}

/** Próximo horário "redondo": amanhã às 9h se já passou das 17h. */
function sugestao() {
  const d = new Date();
  if (d.getHours() >= 17) {
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
  } else {
    d.setHours(d.getHours() + 1, 0, 0, 0);
  }
  return d;
}

const dataLonga = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "2-digit",
  month: "long",
});
const hora = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" });

export function descreverAgendamento(inicio: string, fim: string | null) {
  const i = new Date(inicio);
  const texto = `${dataLonga.format(i)}, ${hora.format(i)}`;
  return fim ? `${texto} – ${hora.format(new Date(fim))}` : texto;
}

export function ModalAgendar({
  chamado,
  aberto,
  aoFechar,
}: {
  chamado: ChamadoDetalhe;
  aberto: boolean;
  aoFechar: () => void;
}) {
  const avisar = useAvisos();
  const atualizar = useAtualizarChamado(chamado.id);

  const inicial = () => {
    const i = chamado.agendamento_inicio
      ? new Date(chamado.agendamento_inicio)
      : sugestao();
    const f = chamado.agendamento_fim
      ? new Date(chamado.agendamento_fim)
      : null;
    return {
      data: paraData(i),
      inicio: paraHora(i),
      fim: f
        ? paraHora(f)
        : chamado.agendamento_inicio
          ? ""
          : paraHora(new Date(i.getTime() + 3600_000)),
      observacao: "",
      avisarSolicitante: true,
      mudarStatus: chamado.status.nome !== "Agendamento",
    };
  };
  const [f, setF] = useState(inicial);
  const [abertoAntes, setAbertoAntes] = useState(aberto);
  if (aberto !== abertoAntes) {
    setAbertoAntes(aberto);
    if (aberto) setF(inicial());
  }
  const definir = (c: Partial<typeof f>) => setF((a) => ({ ...a, ...c }));

  const fimInvalido = Boolean(f.fim) && f.fim <= f.inicio;
  const remarcando = Boolean(chamado.agendamento_inicio);

  const salvar = useMutation({
    mutationFn: () =>
      api(`/chamados/${chamado.id}/agendamento`, {
        metodo: "PUT",
        corpo: {
          inicio: new Date(`${f.data}T${f.inicio}`).toISOString(),
          fim: f.fim ? new Date(`${f.data}T${f.fim}`).toISOString() : null,
          avisar_solicitante: f.avisarSolicitante,
          mudar_status: f.mudarStatus,
          observacao: f.observacao.trim() || null,
        },
      }),
    onSuccess: async () => {
      await atualizar();
      aoFechar();
      avisar({
        tipo: "sucesso",
        mensagem: remarcando
          ? "Atendimento remarcado."
          : "Atendimento agendado.",
      });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível agendar",
        mensagem: e.message,
      }),
  });

  const desmarcar = useMutation({
    mutationFn: () =>
      api(`/chamados/${chamado.id}/agendamento/desmarcar`, {
        metodo: "POST",
        corpo: {
          avisar_solicitante: f.avisarSolicitante,
          motivo: f.observacao.trim() || null,
        },
      }),
    onSuccess: async () => {
      await atualizar();
      aoFechar();
      avisar({ tipo: "sucesso", mensagem: "Agendamento desmarcado." });
    },
    onError: (e) =>
      avisar({
        tipo: "erro",
        titulo: "Não foi possível desmarcar",
        mensagem: e.message,
      }),
  });

  const duracaoAtual = f.fim
    ? (() => {
        const [h1, m1] = f.inicio.split(":").map(Number);
        const [h2, m2] = f.fim.split(":").map(Number);
        return h2 * 60 + m2 - (h1 * 60 + m1);
      })()
    : 0;

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={remarcando ? "Remarcar atendimento" : "Agendar atendimento"}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!fimInvalido) salvar.mutate();
        }}
      >
        {remarcando && chamado.agendamento_inicio && (
          <p className="flex items-center gap-2 rounded-xl bg-marca-500/10 px-3 py-2.5 text-sm text-marca-700 dark:text-marca-200">
            <IconCalendarEvent size={16} className="shrink-0" />
            <span>
              Agendado para{" "}
              <strong className="font-semibold">
                {descreverAgendamento(
                  chamado.agendamento_inicio,
                  chamado.agendamento_fim,
                )}
              </strong>
            </span>
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
          <Campo
            rotulo="Dia"
            type="date"
            required
            value={f.data}
            min={paraData(new Date())}
            onChange={(e) => definir({ data: e.currentTarget.value })}
            data-autofocus
          />
          <Campo
            rotulo="Das"
            type="time"
            required
            value={f.inicio}
            onChange={(e) => {
              const novo = e.currentTarget.value;
              // mantém a duração escolhida ao mudar o início
              definir({
                inicio: novo,
                fim:
                  f.fim && duracaoAtual > 0
                    ? somarMinutos(novo, duracaoAtual)
                    : f.fim,
              });
            }}
          />
          <Campo
            rotulo="Até"
            type="time"
            value={f.fim}
            erro={fimInvalido ? "Depois do início" : undefined}
            onChange={(e) => definir({ fim: e.currentTarget.value })}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <IconClock size={14} className="mr-0.5 text-suave" />
          {DURACOES.map((d) => {
            const ativo = d.min === 0 ? !f.fim : duracaoAtual === d.min;
            return (
              <button
                key={d.rotulo}
                type="button"
                onClick={() =>
                  definir({ fim: d.min ? somarMinutos(f.inicio, d.min) : "" })
                }
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs ring-1 transition-colors ring-inset",
                  ativo
                    ? "bg-marca-500/12 font-medium text-marca-600 ring-marca-500/40 dark:text-marca-300"
                    : "text-suave ring-borda hover:bg-superficie-2 hover:text-texto",
                )}
              >
                {d.rotulo}
              </button>
            );
          })}
        </div>

        <Campo
          rotulo={
            remarcando
              ? "Observação ou motivo (opcional)"
              : "Observação (opcional)"
          }
          placeholder="Ex.: o técnico vai levar o teclado novo"
          maxLength={500}
          value={f.observacao}
          onChange={(e) => definir({ observacao: e.currentTarget.value })}
        />

        <div className="flex flex-col divide-y divide-borda rounded-xl border border-borda">
          <label className="flex items-center justify-between gap-4 px-3.5 py-3 text-sm">
            <span>
              Avisar o solicitante
              <span className="block text-xs text-suave">
                A data aparece na conversa e no sino dele.
              </span>
            </span>
            <Interruptor
              rotulo="Avisar o solicitante"
              ligado={f.avisarSolicitante}
              aoMudar={(v) => definir({ avisarSolicitante: v })}
            />
          </label>
          <label className="flex items-center justify-between gap-4 px-3.5 py-3 text-sm">
            <span>
              Mudar o status para Agendamento
              <span className="block text-xs text-suave">
                O prazo (SLA) fica pausado até o atendimento.
              </span>
            </span>
            <Interruptor
              rotulo="Mudar o status para Agendamento"
              ligado={f.mudarStatus}
              aoMudar={(v) => definir({ mudarStatus: v })}
            />
          </label>
        </div>

        <div className="flex items-center gap-2">
          {remarcando && (
            <Botao
              type="button"
              variante="perigo"
              icone={<IconCalendarOff size={16} />}
              carregando={desmarcar.isPending}
              onClick={() => desmarcar.mutate()}
            >
              Desmarcar
            </Botao>
          )}
          <span className="flex-1" />
          <Botao type="button" variante="fantasma" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao
            type="submit"
            icone={<IconCalendarEvent size={16} />}
            carregando={salvar.isPending}
            disabled={fimInvalido}
          >
            {remarcando ? "Remarcar" : "Agendar"}
          </Botao>
        </div>
      </form>
    </Modal>
  );
}
