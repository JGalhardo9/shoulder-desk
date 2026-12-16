"""Sugestão de solução por IA (protótipo). Só operadores; só os grupos de ``ia_grupos``."""

import json
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.api.usuario_atual import OperadorAtual
from app.config import get_settings
from app.db import get_db
from app.models import Chamado, SugestaoIa
from app.models.base import agora_utc
from app.schemas.chamados import DataUTC
from app.services import ia_sugestao as ia
from app.services.chamados import garantir_acesso

router = APIRouter(tags=["Sugestão da IA"])
DB = Annotated[Session, Depends(get_db)]


class ChamadoBase(BaseModel):
    id: int
    codigo: str


class ConsultaFeita(BaseModel):
    banco: str
    objetivo: str
    sql: str
    linhas: int | None = None
    erro: str | None = None


class JaOcorreuOut(ia.JaOcorreu):
    links: list[ChamadoBase]  # os chamados citados que existem, para virar link


class SugestaoOut(BaseModel):
    id: int
    criado_em: DataUTC
    modelo: str
    resumo: str
    causas: list[ia.Causa]
    ja_ocorreu: JaOcorreuOut
    passos: list[str]
    resposta_sugerida: str
    confianca: Literal["baixa", "media", "alta"]
    consultas_feitas: list[ConsultaFeita]
    consultas: int
    custo_usd: Decimal
    util: bool | None


class SituacaoIa(BaseModel):
    disponivel: bool
    motivo: str | None = None
    sugestao: SugestaoOut | None = None


class Avaliacao(BaseModel):
    util: bool


class ResumoIa(BaseModel):
    total: int
    uteis: int
    nao_uteis: int
    custo_usd: Decimal


def _out(db: Session, s: SugestaoIa) -> SugestaoOut:
    conteudo = json.loads(s.conteudo)
    ja = conteudo.pop("ja_ocorreu")
    codigos = ja.get("chamados") or []
    achados = {c.codigo: c.id for c in db.scalars(select(Chamado).where(Chamado.codigo.in_(codigos)))} if codigos else {}
    links = [ChamadoBase(id=achados[c], codigo=c) for c in codigos if c in achados]
    return SugestaoOut(
        id=s.id, criado_em=s.criado_em, modelo=s.modelo, consultas=s.consultas, custo_usd=s.custo_usd, util=s.util,
        ja_ocorreu=JaOcorreuOut(**ja, links=links), **conteudo,
    )


def _motivo_indisponivel(db: Session, chamado: Chamado) -> str | None:
    config = get_settings()
    if not config.ia_habilitada:
        return "A sugestão da IA está desligada."
    if chamado.grupo_id not in ia.grupos_liberados(db, config):
        return "Disponível só para: " + ", ".join(config.ia_grupos) + "."
    return None


@router.get("/chamados/{id_}/sugestao-ia", response_model=SituacaoIa, summary="Última sugestão da IA do chamado")
def situacao(id_: int, db: DB, usuario: OperadorAtual):
    chamado = garantir_acesso(db.get(Chamado, id_), usuario)
    motivo = _motivo_indisponivel(db, chamado)
    ultima = db.scalar(
        select(SugestaoIa).where(SugestaoIa.chamado_id == chamado.id).order_by(SugestaoIa.id.desc()).limit(1)
    )
    return SituacaoIa(disponivel=motivo is None, motivo=motivo, sugestao=_out(db, ultima) if ultima else None)


@router.post("/chamados/{id_}/sugestao-ia", response_model=SugestaoOut, status_code=status.HTTP_201_CREATED,
             summary="Pedir uma sugestão à IA (leva de 10 a 60 segundos)")
def sugerir(id_: int, db: DB, usuario: OperadorAtual):
    chamado = garantir_acesso(db.get(Chamado, id_), usuario)
    motivo = _motivo_indisponivel(db, chamado)
    if motivo:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, motivo)
    try:
        resultado = ia.gerar_sugestao(db, chamado)
    except ia.ErroIa as e:
        codigo = status.HTTP_503_SERVICE_UNAVAILABLE if e.sem_credencial else status.HTTP_502_BAD_GATEWAY
        raise HTTPException(codigo, str(e)) from None
    return _out(db, ia.salvar(db, chamado, usuario.id, resultado))


@router.post("/sugestoes-ia/{id_}/avaliacao", response_model=SugestaoOut, summary="A sugestão ajudou? (👍/👎)")
def avaliar(id_: int, dados: Avaliacao, db: DB, usuario: OperadorAtual):
    s = db.get(SugestaoIa, id_)
    if s is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Sugestão não encontrada.")
    s.util, s.avaliada_em = dados.util, agora_utc()
    db.commit()
    return _out(db, s)


@router.get("/sugestoes-ia/resumo", response_model=ResumoIa, summary="Quantas sugestões, quantas ajudaram, custo")
def resumo(db: DB, usuario: OperadorAtual):
    total, uteis, nao_uteis, custo = db.execute(
        select(
            func.count(SugestaoIa.id),
            func.coalesce(func.sum(case((SugestaoIa.util.is_(True), 1), else_=0)), 0),
            func.coalesce(func.sum(case((SugestaoIa.util.is_(False), 1), else_=0)), 0),
            func.coalesce(func.sum(SugestaoIa.custo_usd), 0),
        )
    ).one()
    return ResumoIa(total=total, uteis=uteis, nao_uteis=nao_uteis, custo_usd=Decimal(str(custo)))
