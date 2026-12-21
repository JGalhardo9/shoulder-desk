"""Contratos (entrada e saída) de app/api/indicadores.py."""

from pydantic import BaseModel


class Periodo(BaseModel):
    criados: int
    finalizados: int


class Mes(BaseModel):
    mes: str  # AAAA-MM
    criados: int
    finalizados: int


class Fatia(BaseModel):
    id: int | None
    nome: str
    total: int
    cor: str | None = None


class Membro(BaseModel):
    """Uma pessoa da equipe filtrada: carga atual e entregas dos últimos 30 dias."""
    id: int
    nome: str
    perfil: str
    em_aberto: int  # chamados das equipes filtradas com ela agora
    atrasados: int  # desses, com o prazo (SLA) vencido
    resolvidos_30_dias: int
    tempo_medio_solucao_horas: float | None
    sla_cumprido_pct: int | None  # % dos resolvidos nos 30 dias sem violar o SLA


class Indicadores(BaseModel):
    grupos_ids: list[int]  # equipes filtradas ([] = todas)
    em_aberto: int
    meus: int
    na_fila: int
    nao_categorizados: int
    sla_vencido: int  # abertos com prazo de solução já passado
    hoje: Periodo
    ultimos_30_dias: Periodo
    anteriores_30_dias: Periodo  # para comparar (variação)
    tempo_medio_solucao_horas: float | None  # finalizados nos últimos 30 dias
    por_mes: list[Mes]  # últimos 12 meses, do mais antigo ao atual
    por_status: list[Fatia]  # em aberto
    por_prioridade: list[Fatia]  # em aberto
    por_grupo: list[Fatia]  # em aberto ("Sem classificação" = sem grupo)
    principais_assuntos: list[Fatia]  # criados nos últimos 30 dias (top 6)
    membros: list[Membro]  # só com equipe filtrada
