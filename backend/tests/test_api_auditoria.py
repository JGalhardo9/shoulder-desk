"""Auditoria: quem/quando/antes/depois de cadastros, SLA e acessos; consulta só admin; segredos fora."""

from datetime import timedelta

from sqlalchemy.orm import Session

from app.models import AuditoriaLog, Usuario
from app.models.base import agora_utc

ADMIN = {"X-Usuario-Id": "1"}
OPERADOR = {"X-Usuario-Id": "2"}
LOJA = {"X-Usuario-Id": "3"}


def log(client, **params):
    r = client.get("/api/auditoria", params=params, headers=ADMIN)
    assert r.status_code == 200, r.text
    return r.json()


def itens(client, **params):
    return log(client, **params)["itens"]


def test_consulta_so_admin(client):
    for h in (OPERADOR, LOJA):
        assert client.get("/api/auditoria", headers=h).status_code == 403
        assert client.get("/api/auditoria/entidades", headers=h).status_code == 403
    assert client.get("/api/auditoria", headers=ADMIN).status_code == 200


def test_nao_ha_rota_para_alterar_ou_apagar(client):
    assert client.post("/api/auditoria", json={}, headers=ADMIN).status_code == 405
    assert client.delete("/api/auditoria/1", headers=ADMIN).status_code in (404, 405)
    assert client.patch("/api/auditoria/1", json={}, headers=ADMIN).status_code in (404, 405)


def test_carga_inicial_nao_vira_auditoria(client):
    assert log(client)["total"] == 0


def test_cadastro_criar_alterar_apagar(client):
    r = client.post("/api/categorias", json={"nome": "Nova"}, headers=ADMIN)
    cid = r.json()["id"]
    client.patch(f"/api/categorias/{cid}", json={"nome": "Renomeada", "ativo": False}, headers=ADMIN)
    client.delete(f"/api/categorias/{cid}", headers=ADMIN)

    apagar, alterar, criar = itens(client, entidade="Categoria", registro_id=str(cid))
    assert (criar["acao"], criar["origem"], criar["area"]) == ("CRIAR", "USUARIO", "CADASTROS")
    assert criar["usuario"]["id"] == 1 and criar["antes"] is None and criar["depois"]["nome"] == "Nova"
    assert alterar["acao"] == "ALTERAR"
    assert alterar["antes"] == {"nome": "Nova", "ativo": True}
    assert alterar["depois"] == {"nome": "Renomeada", "ativo": False}
    assert alterar["rotulo"] == "Renomeada" and alterar["criado_em"].endswith("Z")
    assert apagar["acao"] == "APAGAR" and apagar["antes"]["nome"] == "Renomeada" and apagar["depois"] is None


def test_sla_prazo_expediente_e_feriado(client):
    sla = client.get("/api/sla", headers=ADMIN).json()[0]
    client.patch(f"/api/sla/{sla['id']}", json={"minutos": sla["minutos"] + 30}, headers=ADMIN)
    e, = itens(client, area="SLA", entidade="Sla")
    assert e["antes"] == {"minutos": sla["minutos"]} and e["depois"] == {"minutos": sla["minutos"] + 30}

    client.post("/api/feriados", json={"data": "2027-03-15", "nome": "Feriado da empresa"}, headers=ADMIN)
    f, = itens(client, entidade="Feriado")
    assert f["acao"] == "CRIAR" and f["depois"]["nome"] == "Feriado da empresa" and f["depois"]["data"] == "2027-03-15"

    dias = client.get("/api/expediente", headers=ADMIN).json()
    dias[0]["inicio"], dias[0]["fim"] = "09:00", "17:00"
    assert client.put("/api/expediente", json=dias, headers=ADMIN).status_code == 200
    assert any(i["entidade"] == "Expediente" and i["acao"] == "ALTERAR" for i in itens(client, area="SLA"))


def test_acessos_perfil_e_equipes(client):
    grupos = client.get("/api/grupos", headers=ADMIN).json()
    g = next(x for x in grupos if x["nome"] == "Sistemas")
    r = client.patch("/api/usuarios/3", json={"perfil": "O", "grupos_ids": [g["id"]]}, headers=ADMIN)
    assert r.status_code == 200, r.text
    u, = itens(client, entidade="Usuario", registro_id="3")
    assert u["area"] == "ACESSOS" and u["usuario"]["id"] == 1
    assert u["antes"]["perfil"] == "S" and u["depois"]["perfil"] == "O"
    assert u["antes"]["grupos"] == [] and u["depois"]["grupos"] == ["Sistemas"]

    client.patch("/api/usuarios/3", json={"ativo": False}, headers=ADMIN)
    bloqueio = itens(client, entidade="Usuario", registro_id="3")[0]
    assert bloqueio["antes"] == {"ativo": True} and bloqueio["depois"] == {"ativo": False}


def test_so_o_que_mudou_e_nada_se_nao_mudou(client):
    cid = client.post("/api/categorias", json={"nome": "Estavel"}, headers=ADMIN).json()["id"]
    antes = log(client)["total"]
    client.patch(f"/api/categorias/{cid}", json={"nome": "Estavel"}, headers=ADMIN)  # mesmo valor
    assert log(client)["total"] == antes


def test_segredos_nunca_aparecem(client):
    r = client.post("/api/webhooks", json={"nome": "ERP", "url": "https://a.com/h", "eventos": ["chamado.criado"]},
                    headers=ADMIN)
    wh = r.json()
    novo = client.post(f"/api/webhooks/{wh['id']}/segredo", headers=ADMIN).json()
    t = client.post("/api/tokens", json={"nome": "t", "escopos": ["chamados:ler"]}, headers=OPERADOR).json()
    bruto = client.get("/api/auditoria", params={"tamanho": 200}, headers=ADMIN).text
    for segredo in (wh["segredo"], novo["segredo"], t["token"]):
        assert segredo not in bruto
    troca = itens(client, entidade="Webhook")[0]
    assert troca["depois"] == {"segredo": "(alterado)"}
    criar_token = itens(client, entidade="ApiToken")[0]
    assert criar_token["depois"]["token_hash"] == "(alterado)" and criar_token["usuario"]["id"] == 2


def test_uso_do_token_nao_gera_ruido_mas_revogar_sim(client):
    t = client.post("/api/tokens", json={"nome": "t", "escopos": ["chamados:ler"]}, headers=OPERADOR).json()
    antes = log(client, entidade="ApiToken")["total"]
    client.get("/api/chamados", headers={"Authorization": f"Bearer {t['token']}"})  # grava ultimo_uso_em
    assert log(client, entidade="ApiToken")["total"] == antes
    client.delete(f"/api/tokens/{t['id']}", headers=OPERADOR)
    revogado = itens(client, entidade="ApiToken")[0]
    assert revogado["acao"] == "ALTERAR" and list(revogado["depois"]) == ["revogado_em"]


def test_origem_token_e_sistema(client, engine):
    t = client.post("/api/tokens", json={"nome": "adm", "escopos": ["cadastros:escrever"]}, headers=ADMIN).json()
    h = {"Authorization": f"Bearer {t['token']}"}
    assert client.post("/api/categorias", json={"nome": "Por token"}, headers=h).status_code == 201
    c = itens(client, entidade="Categoria")[0]
    assert c["origem"] == "TOKEN" and c["usuario"]["id"] == 1
    # fora de uma requisição (job, script): sistema
    from app.models import Categoria
    with Session(engine) as db:
        db.add(Categoria(nome="Pelo sistema"))
        db.commit()
    s = itens(client, entidade="Categoria")[0]
    assert s["origem"] == "SISTEMA" and s["usuario"] is None


def test_alteracao_desfeita_nao_deixa_registro(client, engine):
    from app.models import Categoria
    with Session(engine) as db:
        db.add(Categoria(nome="Vai sumir"))
        db.flush()
        db.rollback()
    assert log(client)["total"] == 0


def test_filtros_e_paginacao(client):
    for n in "ABC":
        client.post("/api/categorias", json={"nome": n}, headers=ADMIN)
    client.post("/api/tipos", json={"nome": "T"}, headers=ADMIN)
    assert log(client)["total"] == 4
    assert log(client, entidade="Categoria")["total"] == 3
    assert log(client, area="CADASTROS", acao="CRIAR")["total"] == 4
    assert log(client, area="SLA")["total"] == 0
    assert log(client, usuario_id=2)["total"] == 0
    p = log(client, tamanho=2, pagina=2)
    assert len(p["itens"]) == 2 and p["total"] == 4
    ids = [i["id"] for i in itens(client)]
    assert ids == sorted(ids, reverse=True)  # mais recentes primeiro
    agora = agora_utc()
    assert log(client, de=(agora + timedelta(days=1)).isoformat() + "Z")["total"] == 0
    assert log(client, de=(agora - timedelta(days=1)).isoformat() + "Z")["total"] == 4
    assert log(client, ate=(agora - timedelta(days=1)).isoformat() + "Z")["total"] == 0


def test_entidades_para_filtro(client):
    e = client.get("/api/auditoria/entidades", headers=ADMIN).json()
    assert set(e) == {"CADASTROS", "SLA", "ACESSOS"}
    assert "Sla" in e["SLA"] and "Usuario" in e["ACESSOS"] and "Categoria" in e["CADASTROS"]


def test_trocar_status_inicial_audita_o_que_deixou_de_ser_inicial(client):
    antigo = next(s for s in client.get("/api/status", headers=ADMIN).json() if s["inicial"])
    novo = client.post("/api/status", json={"nome": "Novo inicial", "situacao": "A"}, headers=ADMIN).json()
    r = client.patch(f"/api/status/{novo['id']}", json={"inicial": True}, headers=ADMIN)
    assert r.status_code == 200, r.text
    rec = [i for i in itens(client, entidade="Status", registro_id=str(antigo["id"])) if i["acao"] == "ALTERAR"]
    assert rec and rec[0]["antes"] == {"inicial": True} and rec[0]["depois"] == {"inicial": False}


def test_apagar_setor_audita_as_areas_que_ficaram_sem_setor(client):
    setor = client.post("/api/setores", json={"nome": "Setor temp"}, headers=ADMIN).json()
    grupo = client.post("/api/grupos", json={"nome": "Area temp", "setor_id": setor["id"]}, headers=ADMIN).json()
    assert client.delete(f"/api/setores/{setor['id']}", headers=ADMIN).status_code == 204
    rec = [i for i in itens(client, entidade="Grupo", registro_id=str(grupo["id"])) if i["acao"] == "ALTERAR"]
    assert rec and rec[0]["antes"] == {"setor_id": setor["id"]} and rec[0]["depois"] == {"setor_id": None}


def test_apagar_grupo_audita_quem_perdeu_a_equipe(client):
    g = client.post("/api/grupos", json={"nome": "Equipe temp"}, headers=ADMIN).json()
    client.patch("/api/usuarios/2", json={"grupos_ids": [g["id"]]}, headers=ADMIN)
    assert client.delete(f"/api/grupos/{g['id']}", headers=ADMIN).status_code == 204
    perda = itens(client, entidade="Usuario", registro_id="2")[0]
    assert perda["area"] == "ACESSOS" and perda["usuario"]["id"] == 1
    assert perda["antes"]["grupos"] == ["Equipe temp"] and perda["depois"]["grupos"] == []


def test_url_do_webhook_nao_grava_credencial(client, engine):
    # a API já recusa user:senha@, mas a auditoria também mascara (dado antigo, script, outro caminho)
    from app.models import Webhook
    with Session(engine) as db:
        w = Webhook(nome="ERP", url="https://robo:s3nha@erp.exemplo.com/hook", segredo="x",
                    eventos="chamado.criado", criado_por_id=1)
        db.add(w)
        db.commit()
        assert w.url  # carrega o valor antigo
        w.url = "https://outro:xyz123@erp.exemplo.com/h2"
        db.commit()
        wid = w.id
    registros = itens(client, entidade="Webhook", registro_id=str(wid))
    assert len(registros) == 2
    texto = str(registros)
    assert "s3nha" not in texto and "xyz123" not in texto and "robo" not in texto
    assert registros[1]["depois"]["url"] == "https://***@erp.exemplo.com/hook"  # criar
    assert registros[0]["antes"]["url"] == "https://***@erp.exemplo.com/hook"
    assert registros[0]["depois"]["url"] == "https://***@erp.exemplo.com/h2"


def test_criar_status_ja_inicial_troca_o_inicial_e_audita(client):
    antigo = next(s for s in client.get("/api/status", headers=ADMIN).json() if s["inicial"])
    r = client.post("/api/status", json={"nome": "Nasce inicial", "situacao": "A", "inicial": True}, headers=ADMIN)
    assert r.status_code == 201 and r.json()["inicial"] is True and r.json()["ativo"] is True
    atuais = [s for s in client.get("/api/status", headers=ADMIN).json() if s["inicial"]]
    assert [s["id"] for s in atuais] == [r.json()["id"]]
    rec = [i for i in itens(client, entidade="Status", registro_id=str(antigo["id"])) if i["acao"] == "ALTERAR"]
    assert rec and rec[0]["antes"] == {"inicial": True} and rec[0]["depois"] == {"inicial": False}


def test_criar_status_inicial_fechado_continua_422(client):
    r = client.post("/api/status", json={"nome": "Inicial fechado", "situacao": "F", "inicial": True}, headers=ADMIN)
    assert r.status_code == 422


def test_falha_na_auditoria_desfaz_a_alteracao(client, monkeypatch):
    def quebra(*_a, **_k):
        raise RuntimeError("boom")

    monkeypatch.setattr("app.auditoria._linhas", quebra)
    r = client.post("/api/status", json={"nome": "Sem registro", "situacao": "A"}, headers=ADMIN)
    assert r.status_code == 500 and "auditoria" in r.json()["detail"].lower()
    monkeypatch.undo()
    nomes = [s["nome"] for s in client.get("/api/status", headers=ADMIN).json()]
    assert "Sem registro" not in nomes
