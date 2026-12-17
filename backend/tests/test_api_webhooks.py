"""Webhooks de saída: cadastro (admin), eventos enfileirados, assinatura HMAC, tentativas e falhas."""

import hashlib
import hmac
import json
from datetime import timedelta

import pytest
from sqlalchemy.orm import Session

from app.models import WebhookEntrega
from app.models.base import agora_utc
from app.services import webhooks as servico

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


def criar(client, eventos=("chamado.criado",), **extra):
    corpo = {"nome": "ERP", "url": "https://erp.exemplo.com/hook", "eventos": list(eventos)} | extra
    r = client.post("/api/webhooks", json=corpo, headers=ADMIN)
    assert r.status_code == 201, r.text
    return r.json()


def abrir(client):
    r = client.post("/api/chamados", json={"auto_categoria_id": 2, "descricao": "Texto sigiloso da loja"}, headers=LOJA)
    assert r.status_code == 201, r.text
    return r.json()


def entregas(client, wh, **params):
    r = client.get(f"/api/webhooks/{wh['id']}/entregas", params=params, headers=ADMIN)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture
def envios(monkeypatch):
    """Troca o POST de verdade: registra o que seria enviado e devolve o que o teste mandar."""
    class Falso:
        resposta: int | Exception = 200
        enviados: list = []

    Falso.enviados = []

    def falso(url, corpo, cabecalhos):
        Falso.enviados.append((url, corpo, cabecalhos))
        if isinstance(Falso.resposta, Exception):
            raise Falso.resposta
        return Falso.resposta

    monkeypatch.setattr(servico, "_enviar_http", falso)
    return Falso


def test_so_admin(client):
    for h in (OPERADOR, LOJA):
        assert client.get("/api/webhooks", headers=h).status_code == 403
        assert client.post("/api/webhooks", json={}, headers=h).status_code == 403
    assert client.get("/api/webhooks", headers=ADMIN).status_code == 200


def test_cadastro_segredo_so_na_criacao(client):
    wh = criar(client)
    assert wh["segredo"].startswith("whsec_")
    lista = client.get("/api/webhooks", headers=ADMIN).json()
    assert len(lista) == 1 and "segredo" not in lista[0]
    assert "segredo" not in client.get(f"/api/webhooks/{wh['id']}", headers=ADMIN).json()
    novo = client.post(f"/api/webhooks/{wh['id']}/segredo", headers=ADMIN).json()
    assert novo["segredo"] != wh["segredo"]


def test_validacoes(client):
    def post(**e):
        corpo = {"nome": "x", "url": "https://a.com/h", "eventos": ["chamado.criado"]} | e
        return client.post("/api/webhooks", json=corpo, headers=ADMIN).status_code

    assert post(url="ftp://a.com") == 422
    assert post(url="não é url") == 422
    assert post(url="https://usuario:senha@a.com/h") == 422
    assert post(eventos=["chamado.inventado"]) == 422
    assert post(eventos=[]) == 422
    assert post() == 201
    assert "chamado.resposta" in client.get("/api/webhooks/eventos", headers=ADMIN).json()


def test_evento_vira_entrega_so_para_quem_assina(client):
    quer = criar(client, eventos=["chamado.criado"])
    nao_quer = criar(client, eventos=["chamado.status"], nome="Outro")
    desativado = criar(client, eventos=["chamado.criado"], nome="Off", ativo=False)
    abrir(client)
    assert [e["evento"] for e in entregas(client, quer)] == ["chamado.criado"]
    assert entregas(client, nao_quer) == []
    assert entregas(client, desativado) == []


def test_eventos_de_status_e_resposta(client):
    wh = criar(client, eventos=["chamado.status", "chamado.resposta"])
    c = abrir(client)
    status_id = next(s["id"] for s in client.get("/api/status", headers=ADMIN).json() if s["nome"] == "Aguardando Cliente")
    r = client.post(f"/api/chamados/{c['id']}/interacoes", json={"texto": "Pode enviar o print?", "status_id": status_id},
                    headers=OPERADOR)
    assert r.status_code == 201, r.text
    # comentário interno não sai
    client.post(f"/api/chamados/{c['id']}/comentarios", json={"texto": "segredo interno"}, headers=OPERADOR)
    assert sorted(e["evento"] for e in entregas(client, wh)) == ["chamado.resposta", "chamado.status"]


def test_envio_assinado_e_sem_texto_de_resposta(client, engine, envios):
    wh = criar(client)
    c = abrir(client)
    with Session(engine) as db:
        assert servico.entregar_pendentes(db) == 1
    (url, corpo, cab), = envios.enviados
    assert url == "https://erp.exemplo.com/hook"
    esperado = "sha256=" + hmac.new(wh["segredo"].encode(), f"{cab['X-ShoulderDesk-Timestamp']}.".encode() + corpo,
                                    hashlib.sha256).hexdigest()
    assert hmac.compare_digest(cab["X-ShoulderDesk-Signature"], esperado)
    assert cab["X-ShoulderDesk-Event"] == "chamado.criado"
    dados = json.loads(corpo)
    assert dados["evento"] == "chamado.criado" and dados["chamado"]["id"] == c["id"]
    assert "sigiloso" not in corpo.decode()  # a descrição do chamado não sai
    e, = entregas(client, wh)
    assert e["situacao"] == "ENVIADA" and e["http_status"] == 200 and e["tentativas"] == 1


def test_falha_tenta_de_novo_e_depois_desiste(client, engine, envios):
    wh = criar(client)
    abrir(client)
    envios.resposta = 500
    agora = agora_utc()
    with Session(engine) as db:
        assert servico.entregar_pendentes(db, agora) == 1
        assert servico.entregar_pendentes(db, agora + timedelta(seconds=30)) == 0  # ainda na espera
    e, = entregas(client, wh)
    assert e["situacao"] == "PENDENTE" and e["tentativas"] == 1 and "HTTP 500" in e["erro"]

    with Session(engine) as db:
        for i in range(1, servico.MAX_TENTATIVAS):
            assert servico.entregar_pendentes(db, agora + timedelta(hours=3 * i)) == 1
    e, = entregas(client, wh)
    assert e["situacao"] == "FALHA" and e["tentativas"] == servico.MAX_TENTATIVAS and e["http_status"] == 500
    assert entregas(client, wh, situacao="FALHA") == [e]
    assert entregas(client, wh, situacao="ENVIADA") == []


def test_erro_de_rede_fica_registrado_e_reenvio_manual(client, engine, envios):
    wh = criar(client)
    abrir(client)
    envios.resposta = ConnectionError("sem rota")
    with Session(engine) as db:
        servico.entregar_pendentes(db)
    e, = entregas(client, wh)
    assert e["situacao"] == "PENDENTE" and "ConnectionError" in e["erro"] and e["http_status"] is None

    envios.resposta = 204
    r = client.post(f"/api/webhooks/entregas/{e['id']}/reenviar", headers=ADMIN)
    assert r.status_code == 200 and r.json()["situacao"] == "ENVIADA" and r.json()["tentativas"] == 1
    assert client.post("/api/webhooks/entregas/9999/reenviar", headers=ADMIN).status_code == 404


def test_teste_manual(client, envios):
    wh = criar(client)
    r = client.post(f"/api/webhooks/{wh['id']}/testar", headers=ADMIN)
    assert r.status_code == 201 and r.json()["evento"] == "webhook.teste" and r.json()["situacao"] == "ENVIADA"
    assert envios.enviados[0][2]["X-ShoulderDesk-Event"] == "webhook.teste"


def test_webhook_desativado_depois_nao_envia(client, engine, envios):
    wh = criar(client)
    abrir(client)
    client.patch(f"/api/webhooks/{wh['id']}", json={"ativo": False}, headers=ADMIN)
    with Session(engine) as db:
        servico.entregar_pendentes(db)
    assert envios.enviados == []
    assert entregas(client, wh)[0]["situacao"] == "FALHA"


def test_alterar_e_apagar(client, engine):
    wh = criar(client)
    abrir(client)
    r = client.patch(f"/api/webhooks/{wh['id']}", json={"eventos": ["chamado.status"], "nome": "ERP 2"}, headers=ADMIN)
    assert r.status_code == 200 and r.json()["eventos"] == ["chamado.status"] and r.json()["nome"] == "ERP 2"
    assert client.delete(f"/api/webhooks/{wh['id']}", headers=ADMIN).status_code == 204
    assert client.get(f"/api/webhooks/{wh['id']}", headers=ADMIN).status_code == 404
    with Session(engine) as db:
        assert db.query(WebhookEntrega).count() == 0
