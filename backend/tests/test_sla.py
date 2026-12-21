"""SLA: calendário útil, pausa, violação e telas de configuração.
Auto-categoria 2 = Alta x Alta -> prioridade Crítica (4 h úteis para o chamado inteiro)."""

from datetime import date, datetime, timedelta

from sqlalchemy.orm import Session

from app.models import Chamado, ChamadoLog
from app.services import notificacoes, sla as sla_servico
from app.services.sla import Calendario

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}

# segunda a sexta, 08:00-18:00 (Brasília = UTC-3)
CAL = Calendario({d: (480, 1080) for d in range(5)}, frozenset({date(2026, 12, 25)}))


def utc(texto: str) -> datetime:
    """Hora de Brasília -> UTC sem fuso (como o banco guarda)."""
    return datetime.fromisoformat(texto) + timedelta(hours=3)


# ---------------------------------------------------------------------------
# Calendário
# ---------------------------------------------------------------------------

def test_datas_dos_testes():
    assert date(2026, 12, 11).weekday() == 4  # sexta
    assert date(2026, 12, 14).weekday() == 0  # segunda


def test_soma_pula_noite_e_fim_de_semana():
    # sexta 17:00 + 2 h úteis = segunda 09:00
    assert CAL.somar(utc("2026-12-11T17:00"), 120) == utc("2026-12-14T09:00")


def test_soma_antes_do_expediente_comeca_na_abertura():
    assert CAL.somar(utc("2026-12-14T06:00"), 30) == utc("2026-12-14T08:30")


def test_soma_pula_feriado():
    # quinta 24/12 17:00 + 2 h: 1 h na quinta, sexta 25 é Natal -> segunda 28 às 09:00
    assert CAL.somar(utc("2026-12-24T17:00"), 120) == utc("2026-12-28T09:00")


def test_minutos_uteis_entre():
    assert CAL.entre(utc("2026-12-11T17:00"), utc("2026-12-14T09:00")) == 120
    assert CAL.entre(utc("2026-12-12T10:00"), utc("2026-12-13T10:00")) == 0  # fim de semana
    assert CAL.entre(utc("2026-12-14T09:00"), utc("2026-12-14T08:00")) == 0  # ordem invertida


def test_sem_expediente_conta_corrido():
    corrido = Calendario({})
    assert corrido.somar(utc("2026-12-12T10:00"), 90) == utc("2026-12-12T11:30")
    assert corrido.entre(utc("2026-12-12T10:00"), utc("2026-12-12T11:30")) == 90


# ---------------------------------------------------------------------------
# Chamado
# ---------------------------------------------------------------------------

def abrir(client, **dados):
    corpo = {"auto_categoria_id": 2, "descricao": "Caixa 2 não abre"} | dados
    r = client.post("/api/chamados", json=corpo, headers=LOJA)
    assert r.status_code == 201, r.text
    return r.json()


def ver(client, id_, headers=OPERADOR):
    return client.get(f"/api/chamados/{id_}", headers=headers).json()


def status_id(client, nome):
    return next(s["id"] for s in client.get("/api/status", headers=ADMIN).json() if s["nome"] == nome)


def interagir(client, id_, **dados):
    r = client.post(f"/api/chamados/{id_}/interacoes", json=dados, headers=OPERADOR)
    assert r.status_code == 201, r.text


def test_chamado_nasce_com_sla_da_prioridade(client):
    c = abrir(client)
    d = ver(client, c["id"])
    assert d["sla_resumo"]["nome"] == "SLA Crítica"
    assert d["sla_resumo"]["minutos"] == 240
    assert d["sla_expira_em"] is not None
    assert d["sla_resumo"]["situacao"] in ("no_prazo", "em_risco", "atrasado")
    assert "primeiro_atendimento" not in d["sla_resumo"]  # um prazo só, para o chamado inteiro


def test_solicitante_nao_ve_sla(client):
    c = abrir(client)
    assert ver(client, c["id"], LOJA)["sla_resumo"] is None
    lista = client.get("/api/chamados", headers=LOJA).json()["itens"]
    assert lista[0]["sla_resumo"] is None
    assert client.get("/api/chamados", headers=OPERADOR).json()["itens"][0]["sla_resumo"]["nome"] == "SLA Crítica"


def test_primeira_resposta_nao_encerra_o_prazo(client):
    c = abrir(client)
    interagir(client, c["id"], texto="Estamos vendo.", status_id=status_id(client, "Andamento"))
    r = ver(client, c["id"])["sla_resumo"]
    assert r["cumprido_em"] is None and r["restante_minutos"] is not None


def test_pausa_e_retomada(client):
    c = abrir(client)
    interagir(client, c["id"], status_id=status_id(client, "Aguardando Cliente"), texto="Pode mandar um print?")
    d = ver(client, c["id"])
    assert d["sla_resumo"]["pausado"] and d["sla_expira_em"] is None
    assert d["sla_resumo"]["situacao"] == "pausado"

    interagir(client, c["id"], status_id=status_id(client, "Andamento"))
    d = ver(client, c["id"])
    assert not d["sla_resumo"]["pausado"] and d["sla_expira_em"] is not None


def test_finalizar_fecha_a_solucao(client):
    c = abrir(client)
    causa = client.get("/api/causas", headers=ADMIN).json()[0]["id"]
    finalizado = next(s["id"] for s in client.get("/api/status", headers=ADMIN).json() if s["situacao"] == "F")
    interagir(client, c["id"], status_id=finalizado, causa_id=causa, texto="Resolvido.")
    r = ver(client, c["id"])["sla_resumo"]
    assert r["situacao"] == "cumprido" and r["cumprido_em"] is not None and not r["pausado"]


def test_trocar_prioridade_troca_o_sla(client):
    c = abrir(client)
    r = client.patch(f"/api/chamados/{c['id']}", json={"impacto": 1, "urgencia": 1}, headers=OPERADOR)
    assert r.status_code == 200, r.text
    assert r.json()["sla_resumo"]["nome"] == "SLA Planejada"


def test_verificacao_marca_violacao(client, engine):
    c = abrir(client)
    with Session(engine) as db:
        chamado = db.get(Chamado, c["id"])
        chamado.sla_expira_em = datetime(2020, 1, 1)
        db.commit()
        assert sla_servico.verificar_violacoes(db) == 1
        assert sla_servico.verificar_violacoes(db) == 0  # não marca de novo
        acoes = [l.acao for l in db.query(ChamadoLog).filter_by(chamado_id=c["id"])]
        assert acoes.count("SLA_VIOLADO") == 1
    d = ver(client, c["id"])
    assert d["sla_resumo"]["violado"] and d["sla_resumo"]["situacao"] == "atrasado"


def test_violacao_com_dois_processos_avisa_uma_vez(client, engine):
    """Duas verificações que já leram o chamado como "não marcado" (corrida): só a primeira notifica."""
    c = abrir(client)
    with Session(engine) as db:
        db.get(Chamado, c["id"]).sla_expira_em = datetime(2020, 1, 1)
        db.commit()
    with Session(engine) as a, Session(engine) as b:
        assert sla_servico._reservar(a, c["id"], sla_violado=True, sla_avisado=True) is True
        a.commit()
        assert sla_servico._reservar(b, c["id"], sla_violado=True, sla_avisado=True) is False
    with Session(engine) as db:
        assert sla_servico.verificar_violacoes(db) == 0
        assert db.query(ChamadoLog).filter_by(chamado_id=c["id"], acao="SLA_VIOLADO").count() == 0


def test_aviso_de_15_min_uma_vez_so(client, engine, monkeypatch):
    avisos = []
    monkeypatch.setattr(notificacoes, "sla_perto_de_vencer", lambda db, c, m: avisos.append(c.id))
    c = abrir(client)
    agora = datetime(2026, 5, 4, 12, 0)
    with Session(engine) as db:
        db.get(Chamado, c["id"]).sla_expira_em = agora + timedelta(minutes=10)
        db.commit()
    with Session(engine) as a, Session(engine) as b:
        assert sla_servico._reservar(a, c["id"], sla_avisado=True) is True
        a.commit()
        assert sla_servico._reservar(b, c["id"], sla_avisado=True) is False
    with Session(engine) as db:
        sla_servico.verificar_violacoes(db, agora)
        sla_servico.verificar_violacoes(db, agora)
        assert avisos == []  # já reservado acima, nada repetido


def test_verificacoes_seguidas_geram_um_aviso_e_uma_violacao(client, engine, monkeypatch):
    avisos, vencidos = [], []
    monkeypatch.setattr(notificacoes, "sla_perto_de_vencer", lambda db, c, m: avisos.append(c.id))
    monkeypatch.setattr(notificacoes, "sla_vencido", lambda db, c: vencidos.append(c.id))
    c = abrir(client)
    agora = datetime(2026, 5, 4, 12, 0)
    with Session(engine) as db:
        db.get(Chamado, c["id"]).sla_expira_em = agora + timedelta(minutes=10)
        db.commit()
        sla_servico.verificar_violacoes(db, agora)
        sla_servico.verificar_violacoes(db, agora)
        assert avisos == [c["id"]]
        depois = agora + timedelta(minutes=30)
        assert sla_servico.verificar_violacoes(db, depois) == 1
        assert sla_servico.verificar_violacoes(db, depois) == 0
        assert vencidos == [c["id"]]
        assert db.query(ChamadoLog).filter_by(chamado_id=c["id"], acao="SLA_VIOLADO").count() == 1


# ---------------------------------------------------------------------------
# Configuração
# ---------------------------------------------------------------------------

def test_prazos_por_prioridade(client):
    lista = client.get("/api/sla", headers=OPERADOR).json()
    assert [s["prioridade"]["nome"] for s in lista] == ["Crítica", "Alta", "Média", "Baixa", "Planejada"]
    sid = lista[0]["id"]
    assert client.patch(f"/api/sla/{sid}", json={"minutos": 300}, headers=OPERADOR).status_code == 403
    r = client.patch(f"/api/sla/{sid}", json={"minutos": 300}, headers=ADMIN)
    assert r.status_code == 200 and r.json()["minutos"] == 300
    assert client.patch(f"/api/sla/{sid}", json={"minutos": 0}, headers=ADMIN).status_code == 422


def test_expediente(client):
    dias = client.get("/api/expediente", headers=OPERADOR).json()
    assert [d["aberto"] for d in dias] == [True] * 5 + [False] * 2
    dias[5] |= {"aberto": True, "inicio": "09:00", "fim": "13:00"}
    r = client.put("/api/expediente", json=dias, headers=ADMIN)
    assert r.status_code == 200 and r.json()[5] == {"dia_semana": 5, "nome": "Sábado", "aberto": True,
                                                    "inicio": "09:00", "fim": "13:00"}
    dias[5]["fim"] = "08:00"
    assert client.put("/api/expediente", json=dias, headers=ADMIN).status_code == 422


def test_feriados(client):
    assert len(client.get("/api/feriados", params={"ano": 2026}, headers=OPERADOR).json()) == 10
    r = client.post("/api/feriados", json={"data": "2026-01-25", "nome": "Aniversário de SP"}, headers=ADMIN)
    assert r.status_code == 201
    assert client.post("/api/feriados", json={"data": "2026-01-25", "nome": "X"}, headers=ADMIN).status_code == 409
    assert client.delete(f"/api/feriados/{r.json()['id']}", headers=OPERADOR).status_code == 403
    assert client.delete(f"/api/feriados/{r.json()['id']}", headers=ADMIN).status_code == 204


def test_prazo_novo_zera_o_aviso(client, engine):
    c = abrir(client)
    with Session(engine) as db:
        chamado = db.get(Chamado, c["id"])
        chamado.sla_avisado = True
        db.commit()
    client.patch(f"/api/chamados/{c['id']}", json={"impacto": 1, "urgencia": 1}, headers=OPERADOR)
    with Session(engine) as db:
        assert db.get(Chamado, c["id"]).sla_avisado is False
