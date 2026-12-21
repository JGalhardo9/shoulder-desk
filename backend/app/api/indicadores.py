"""Indicadores do dashboard (só operadores).

Datas: o banco guarda UTC; "hoje" e "mês" são contados no horário de Brasília,
convertendo os limites do período para UTC (funciona igual no SQLite e no SQL Server).
"""

from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, null, select
from sqlalchemy.orm import Session

from app.api.usuario_atual import OperadorAtual
from app.codigo_chamado import BRASILIA
from app.db import get_db
from app.models import AutoCategoria, Chamado, Grupo, GrupoOperador, Perfil, Prioridade, Status, Usuario
from app.models.base import agora_utc
from app.permissoes import pode_ver_visao_geral
from app.services.chamados import ENCERRADOS

router = APIRouter(prefix="/indicadores", tags=["Indicadores"])
DB = Annotated[Session, Depends(get_db)]

MESES = 12
JANELA_DIAS = 30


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


def _utc(local: datetime) -> datetime:
    """Hora de Brasília (sem fuso) -> UTC sem fuso (como o banco guarda)."""
    return local.replace(tzinfo=BRASILIA).astimezone(UTC).replace(tzinfo=None)


def _inicio_do_dia(agora_local: datetime) -> datetime:
    return agora_local.replace(hour=0, minute=0, second=0, microsecond=0, tzinfo=None)


def _meses(agora_local: datetime) -> list[tuple[str, datetime, datetime]]:
    """[(AAAA-MM, início UTC, fim UTC)] dos últimos 12 meses, o atual por último."""
    ano, mes = agora_local.year, agora_local.month
    lista = []
    for _ in range(MESES):
        inicio = datetime(ano, mes, 1)
        fim = datetime(ano + (mes == 12), mes % 12 + 1, 1)
        lista.append((f"{ano:04d}-{mes:02d}", _utc(inicio), _utc(fim)))
        ano, mes = (ano - 1, 12) if mes == 1 else (ano, mes - 1)
    return lista[::-1]


@router.get("", response_model=Indicadores, summary="Números e séries do dashboard")
def indicadores(db: DB, usuario: OperadorAtual,
                grupo_ids: Annotated[list[int] | None, Query(description="Só estas equipes (vazio = todas)")] = None,
                geral: Annotated[bool, Query(description="Administrador: todas as equipes somadas")] = False):
    """Com `grupo_ids`, tudo é contado só nos chamados dessas equipes e vem a lista por membro.

    Quem tem equipe em Acessos só vê as próprias equipes: sem `grupo_ids` vêm todas as dele juntas;
    pedir outra equipe dá 403. O administrador (coordenador) também vê a visão geral (`geral=true`),
    só não abre outra equipe sozinha. Sem equipe nenhuma (administrador geral) vê tudo.
    """
    if geral and not pode_ver_visao_geral(usuario):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Só a coordenação vê a visão geral.")
    ids = [] if geral else _equipes_permitidas(usuario, grupo_ids)
    equipe = [Chamado.grupo_id.in_(ids)] if ids else []
    agora = agora_utc()
    agora_local = datetime.now(BRASILIA).replace(tzinfo=None)

    def contar(*filtros) -> int:
        return db.scalar(select(func.count(Chamado.id)).where(*equipe, *filtros)) or 0

    aberto = Chamado.status.has(Status.situacao.not_in(ENCERRADOS))

    def periodo(inicio: datetime, fim: datetime) -> Periodo:
        return Periodo(
            criados=contar(Chamado.criado_em >= inicio, Chamado.criado_em < fim),
            finalizados=contar(Chamado.resolvido_em >= inicio, Chamado.resolvido_em < fim),
        )

    hoje = _utc(_inicio_do_dia(agora_local))
    ha30 = agora - timedelta(days=JANELA_DIAS)
    ha60 = agora - timedelta(days=2 * JANELA_DIAS)

    # tempo médio de solução (em Python: diferença de datas não é igual entre os bancos)
    resolvidos = db.execute(
        select(Chamado.operador_id, Chamado.criado_em, Chamado.resolvido_em, Chamado.sla_violado)
        .where(*equipe, Chamado.resolvido_em >= ha30)
    ).all()
    tempo_medio = _media_horas([(c, r) for _, c, r, _ in resolvidos])

    def agrupar(id_, nome, cor, relacao, chave_ordem) -> list[Fatia]:
        """Chamados em aberto agrupados por um cadastro (sem cadastro = "Sem classificação")."""
        chaves = [id_, nome] + ([cor] if cor is not None else [])
        linhas = db.execute(
            select(id_, nome, cor if cor is not None else null(), func.count(Chamado.id))
            .select_from(Chamado).outerjoin(relacao).where(aberto, *equipe)
            .group_by(*chaves)
        ).all()
        lista = [Fatia(id=i, nome=n or "Sem classificação", cor=c, total=t) for i, n, c, t in linhas]
        return sorted(lista, key=chave_ordem)

    maior_primeiro = lambda f: (-f.total, f.nome)  # noqa: E731
    por_status = agrupar(Status.id, Status.nome, Status.cor, Chamado.status, maior_primeiro)
    por_prioridade = agrupar(Prioridade.id, Prioridade.nome, Prioridade.cor, Chamado.prioridade, lambda f: f.id or 99)
    por_grupo = agrupar(Grupo.id, Grupo.nome, None, Chamado.grupo, maior_primeiro)
    assuntos = db.execute(
        select(Chamado.auto_categoria_id, func.coalesce(AutoCategoria.assunto, "Assunto livre"), func.count(Chamado.id))
        .select_from(Chamado).outerjoin(Chamado.auto_categoria)
        .where(*equipe, Chamado.criado_em >= ha30)
        .group_by(Chamado.auto_categoria_id, AutoCategoria.assunto)
        .order_by(func.count(Chamado.id).desc())
        .limit(6)
    ).all()

    membros = _membros(db, ids, aberto, agora, resolvidos) if ids else []

    return Indicadores(
        grupos_ids=ids,
        em_aberto=contar(aberto),
        meus=contar(aberto, Chamado.operador_id == usuario.id),
        na_fila=contar(aberto, Chamado.operador_id.is_(None)),
        nao_categorizados=contar(aberto, Chamado.grupo_id.is_(None)),
        sla_vencido=contar(aberto, Chamado.sla_expira_em < agora),
        hoje=periodo(hoje, agora + timedelta(seconds=1)),
        ultimos_30_dias=periodo(ha30, agora + timedelta(seconds=1)),
        anteriores_30_dias=periodo(ha60, ha30),
        tempo_medio_solucao_horas=tempo_medio,
        por_mes=[Mes(mes=m, **periodo(i, f).model_dump()) for m, i, f in _meses(agora_local)],
        por_status=por_status,
        por_prioridade=por_prioridade,
        por_grupo=por_grupo,
        principais_assuntos=[Fatia(id=a, nome=n, total=t) for a, n, t in assuntos],
        membros=membros,
    )


def _equipes_permitidas(usuario: Usuario, pedidas: list[int] | None) -> list[int]:
    pedidas = sorted(set(pedidas or []))
    minhas = sorted(g.id for g in usuario.grupos)
    if not minhas:
        return pedidas  # administrador geral: qualquer equipe (ou todas)
    if not pedidas:
        return minhas
    if set(pedidas) - set(minhas):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Você só vê os indicadores das suas equipes.")
    return pedidas


def _media_horas(pares) -> float | None:
    """Média de (resolvido - criado) em horas (em Python: diferença de datas muda entre os bancos)."""
    horas = [(r - c).total_seconds() / 3600 for c, r in pares if r and c and r >= c]
    return round(sum(horas) / len(horas), 1) if horas else None


def _membros(db: Session, ids: list[int], aberto, agora: datetime, resolvidos) -> list[Membro]:
    """Quem é das equipes (operadores e coordenadores) + quem atendeu chamados delas."""
    pessoas = {u.id: u for u in db.scalars(
        select(Usuario).join(GrupoOperador, GrupoOperador.usuario_id == Usuario.id)
        .where(GrupoOperador.grupo_id.in_(ids), Usuario.ativo.is_(True),
               Usuario.perfil.in_([Perfil.OPERADOR, Perfil.ADMINISTRADOR]))
    )}
    carga = dict(db.execute(
        select(Chamado.operador_id, func.count(Chamado.id))
        .where(Chamado.grupo_id.in_(ids), aberto, Chamado.operador_id.is_not(None))
        .group_by(Chamado.operador_id)).all())
    atrasados = dict(db.execute(
        select(Chamado.operador_id, func.count(Chamado.id))
        .where(Chamado.grupo_id.in_(ids), aberto, Chamado.operador_id.is_not(None), Chamado.sla_expira_em < agora)
        .group_by(Chamado.operador_id)).all())
    por_pessoa: dict[int, list] = {}
    for op, c, r, violado in resolvidos:
        if op is not None:
            por_pessoa.setdefault(op, []).append((c, r, violado))
    # quem atendeu chamados da equipe mas não está nela (ex.: saiu ou é de outra área) também conta
    faltam = (set(carga) | set(por_pessoa)) - set(pessoas)
    if faltam:
        pessoas |= {u.id: u for u in db.scalars(select(Usuario).where(Usuario.id.in_(faltam)))}

    lista = []
    for uid, u in pessoas.items():
        feitos = por_pessoa.get(uid, [])
        lista.append(Membro(
            id=uid, nome=u.nome, perfil=u.perfil.value,
            em_aberto=carga.get(uid, 0), atrasados=atrasados.get(uid, 0),
            resolvidos_30_dias=len(feitos),
            tempo_medio_solucao_horas=_media_horas([(c, r) for c, r, _ in feitos]),
            sla_cumprido_pct=round(100 * sum(not v for _, _, v in feitos) / len(feitos)) if feitos else None,
        ))
    return sorted(lista, key=lambda m: (-m.em_aberto, -m.resolvidos_30_dias, m.nome))
