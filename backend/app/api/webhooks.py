"""Webhooks de saída (cadastro, segredo, entregas). Tudo só para administrador."""

import json
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.comum import obter_ou_404, salvar
from app.api.usuario_atual import AdminAtual, admin_atual
from app.db import get_db
from app.models import Webhook, WebhookEntrega
from app.models.base import agora_utc
from app.services import webhooks as servico
from app.schemas.webhooks import EntregaOut, WebhookAlterar, WebhookCriado, WebhookCriar, WebhookOut

router = APIRouter(prefix="/webhooks", tags=["Webhooks"], dependencies=[Depends(admin_atual)])
DB = Annotated[Session, Depends(get_db)]


def _segredo_cifrado() -> tuple[str, str]:
    """(segredo novo em texto, o mesmo cifrado). Sem a chave do servidor, recusa: nunca grava em texto puro."""
    segredo = servico.novo_segredo()
    try:
        return segredo, servico.cifrar(segredo)
    except servico.ErroConfiguracao as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from None


def _out(w: Webhook) -> dict:
    return {"id": w.id, "nome": w.nome, "url": w.url, "eventos": w.eventos.split(","), "ativo": w.ativo,
            "criado_em": w.criado_em}


@router.get("/eventos", summary="Eventos que um webhook pode assinar")
def eventos() -> list[str]:
    return servico.EVENTOS


@router.get("", response_model=list[WebhookOut], summary="Webhooks")
def listar(db: DB):
    return [_out(w) for w in db.scalars(select(Webhook).order_by(Webhook.nome))]


@router.post("", response_model=WebhookCriado, status_code=status.HTTP_201_CREATED, summary="Criar webhook")
def criar(dados: WebhookCriar, db: DB, admin: AdminAtual):
    segredo, cifrado = _segredo_cifrado()
    w = Webhook(nome=dados.nome, url=dados.url, eventos=",".join(dados.eventos), ativo=dados.ativo,
                segredo=cifrado, criado_por_id=admin.id)
    db.add(w)
    salvar(db, w)
    return _out(w) | {"segredo": segredo}


@router.get("/{id_}", response_model=WebhookOut, summary="Ver webhook")
def ver(id_: int, db: DB):
    return _out(obter_ou_404(db, Webhook, id_, "Webhook"))


@router.patch("/{id_}", response_model=WebhookOut, summary="Alterar webhook")
def alterar(id_: int, dados: WebhookAlterar, db: DB):
    w = obter_ou_404(db, Webhook, id_, "Webhook")
    for campo, valor in dados.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(w, campo, ",".join(valor) if campo == "eventos" else valor)
    salvar(db, w)
    return _out(w)


@router.post("/{id_}/segredo", response_model=WebhookCriado, summary="Trocar o segredo da assinatura")
def trocar_segredo(id_: int, db: DB):
    w = obter_ou_404(db, Webhook, id_, "Webhook")
    segredo, w.segredo = _segredo_cifrado()
    salvar(db, w)
    return _out(w) | {"segredo": segredo}


@router.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar webhook e o registro de envios")
def apagar(id_: int, db: DB):
    w = obter_ou_404(db, Webhook, id_, "Webhook")
    db.execute(delete(WebhookEntrega).where(WebhookEntrega.webhook_id == w.id))
    db.delete(w)
    salvar(db)


@router.post("/{id_}/testar", response_model=EntregaOut, status_code=status.HTTP_201_CREATED,
             summary="Enviar um evento de teste (webhook.teste)")
def testar(id_: int, db: DB):
    w = obter_ou_404(db, Webhook, id_, "Webhook")
    corpo = json.dumps({"id": uuid.uuid4().hex, "evento": "webhook.teste", "ocorrido_em": agora_utc().isoformat() + "Z"})
    e = WebhookEntrega(webhook_id=w.id, evento="webhook.teste", payload=corpo, proxima_tentativa_em=agora_utc())
    db.add(e)
    salvar(db, e)
    servico.entregar_uma(db, e)  # tenta agora, só esta; o resultado fica no registro
    db.refresh(e)
    return e


@router.get("/{id_}/entregas", response_model=list[EntregaOut], summary="Registro de envios (mais novos primeiro)")
def entregas(id_: int, db: DB, situacao: Literal["PENDENTE", "ENVIADA", "FALHA"] | None = None,
             limite: int = Query(50, ge=1, le=200)):
    obter_ou_404(db, Webhook, id_, "Webhook")
    q = select(WebhookEntrega).where(WebhookEntrega.webhook_id == id_)
    if situacao:
        q = q.where(WebhookEntrega.situacao == situacao)
    return db.scalars(q.order_by(WebhookEntrega.id.desc()).limit(limite)).all()


@router.post("/entregas/{entrega_id}/reenviar", response_model=EntregaOut, summary="Reenviar uma entrega")
def reenviar(entrega_id: int, db: DB):
    e = db.get(WebhookEntrega, entrega_id)
    if e is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Entrega não encontrada.")
    servico.reenfileirar(db, e)
    servico.entregar_uma(db, e)
    db.refresh(e)
    return e
