"""Indicadores do dashboard."""

ADMIN = {"X-Usuario-Id": "1"}
LOJA = {"X-Usuario-Id": "3"}


def test_so_operador(client):
    assert client.get("/api/indicadores", headers=LOJA).status_code == 403


def test_vazio(client):
    r = client.get("/api/indicadores", headers=ADMIN)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["em_aberto"] == 0 and d["tempo_medio_solucao_horas"] is None
    assert len(d["por_mes"]) == 12 and d["por_mes"][-1]["criados"] == 0
    assert d["por_mes"][0]["mes"] < d["por_mes"][-1]["mes"]


def test_conta_criados_finalizados_e_agrupamentos(client):
    for ac in (2, 2, 1):
        assert client.post("/api/chamados", json={"auto_categoria_id": ac, "descricao": "x"}, headers=LOJA).status_code == 201
    livre = client.post("/api/chamados", json={"assunto": "Livre", "descricao": "x"}, headers=LOJA).json()

    # finaliza o chamado livre
    resolvido = next(s["id"] for s in client.get("/api/status", headers=ADMIN).json() if s["nome"] == "Resolvido")
    causa = client.get("/api/causas", headers=ADMIN).json()[0]["id"]
    r = client.post(f"/api/chamados/{livre['id']}/interacoes", headers=ADMIN,
                    json={"texto": "ok", "status_id": resolvido, "causa_id": causa})
    assert r.status_code == 201, r.text

    d = client.get("/api/indicadores", headers=ADMIN).json()
    assert d["em_aberto"] == 3 and d["na_fila"] == 3
    assert d["hoje"] == {"criados": 4, "finalizados": 1}
    assert d["ultimos_30_dias"] == {"criados": 4, "finalizados": 1}
    assert d["anteriores_30_dias"] == {"criados": 0, "finalizados": 0}
    assert d["por_mes"][-1] == {"mes": d["por_mes"][-1]["mes"], "criados": 4, "finalizados": 1}
    assert d["tempo_medio_solucao_horas"] is not None
    assert sum(f["total"] for f in d["por_status"]) == 3
    assert [f["nome"] for f in d["por_grupo"]] == ["Redes Lojas", "Sistemas"]
    assert [f["id"] for f in d["por_prioridade"]] == sorted(f["id"] for f in d["por_prioridade"])
    assert d["principais_assuntos"][0]["total"] == 2
    assert "Assunto livre" in [a["nome"] for a in d["principais_assuntos"]]


OPERADOR = {"X-Usuario-Id": "2"}  # equipe Sistemas


def test_filtro_por_equipe_e_membros(client):
    sistemas = next(g["id"] for g in client.get("/api/grupos", headers=ADMIN).json() if g["nome"] == "Sistemas")
    for ac in (2, 1):  # 2 = Redes Lojas, 1 = Sistemas
        assert client.post("/api/chamados", json={"auto_categoria_id": ac, "descricao": "x"}, headers=LOJA).status_code == 201
    meu = client.post("/api/chamados", json={"auto_categoria_id": 1, "descricao": "y"}, headers=LOJA).json()
    assert client.post(f"/api/chamados/{meu['id']}/assumir", headers=OPERADOR).status_code == 200

    tudo = client.get("/api/indicadores", headers=ADMIN).json()
    assert tudo["em_aberto"] == 3 and tudo["grupos_ids"] == [] and tudo["membros"] == []

    d = client.get("/api/indicadores", params={"grupo_ids": [sistemas]}, headers=ADMIN).json()
    assert d["grupos_ids"] == [sistemas]
    assert d["em_aberto"] == 2 and d["hoje"]["criados"] == 2
    assert [f["nome"] for f in d["por_grupo"]] == ["Sistemas"]
    op = next(m for m in d["membros"] if m["nome"] == "Operador Teste")
    assert (op["em_aberto"], op["resolvidos_30_dias"], op["sla_cumprido_pct"]) == (1, 0, None)

    resolvido = next(s["id"] for s in client.get("/api/status", headers=ADMIN).json() if s["nome"] == "Resolvido")
    causa = client.get("/api/causas", headers=ADMIN).json()[0]["id"]
    r = client.post(f"/api/chamados/{meu['id']}/interacoes", headers=OPERADOR,
                    json={"texto": "ok", "status_id": resolvido, "causa_id": causa})
    assert r.status_code == 201, r.text
    d = client.get("/api/indicadores", params={"grupo_ids": [sistemas]}, headers=ADMIN).json()
    op = next(m for m in d["membros"] if m["nome"] == "Operador Teste")
    assert (op["em_aberto"], op["resolvidos_30_dias"], op["sla_cumprido_pct"]) == (0, 1, 100)
    assert op["tempo_medio_solucao_horas"] is not None


def test_quem_tem_equipe_so_ve_a_sua(client):
    grupos = {g["nome"]: g["id"] for g in client.get("/api/grupos", headers=ADMIN).json()}
    for ac in (2, 1):  # 2 = Redes Lojas, 1 = Sistemas
        assert client.post("/api/chamados", json={"auto_categoria_id": ac, "descricao": "x"}, headers=LOJA).status_code == 201

    # o operador é de Sistemas: sem filtro já vem só a equipe dele
    d = client.get("/api/indicadores", headers=OPERADOR).json()
    assert d["grupos_ids"] == [grupos["Sistemas"]] and d["em_aberto"] == 1
    r = client.get("/api/indicadores", params={"grupo_ids": [grupos["Redes Lojas"]]}, headers=OPERADOR)
    assert r.status_code == 403

    # o admin vira coordenador de Redes Lojas: passa a ver só ela
    assert client.patch("/api/usuarios/1", json={"grupos_ids": [grupos["Redes Lojas"]]}, headers=ADMIN).status_code == 200
    d = client.get("/api/indicadores", headers=ADMIN).json()
    assert d["grupos_ids"] == [grupos["Redes Lojas"]] and d["em_aberto"] == 1
    assert client.get("/api/indicadores", params={"grupo_ids": [grupos["Sistemas"]]}, headers=ADMIN).status_code == 403

    # ...mas a coordenação também vê a geral (todas as equipes somadas, sem a lista por pessoa)
    d = client.get("/api/indicadores", params={"geral": True}, headers=ADMIN).json()
    assert d["grupos_ids"] == [] and d["em_aberto"] == 2 and d["membros"] == []
    assert client.get("/api/indicadores", params={"geral": True}, headers=OPERADOR).status_code == 403
