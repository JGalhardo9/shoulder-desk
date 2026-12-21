"""Regras de permissão (app/permissoes.py): solicitante, operador (da equipe e de fora) e administrador."""

from types import SimpleNamespace as NS

import pytest

from app import permissoes as p
from app.models import Perfil, SituacaoStatus

ABERTO, ENCERRADO = SituacaoStatus.ABERTO, SituacaoStatus.FINALIZADO


def usuario(id_, perfil, grupos=()):
    return NS(id=id_, perfil=perfil, grupos=[NS(id=g) for g in grupos])


def chamado(solicitante_id=10, situacao=ABERTO, aprovadores=()):
    return NS(solicitante_id=solicitante_id, status=NS(situacao=situacao),
              aprovacoes=[NS(aprovador_id=a) for a in aprovadores])


DONO = usuario(10, Perfil.SOLICITANTE)
OUTRO = usuario(11, Perfil.SOLICITANTE)
OP_DA_EQUIPE = usuario(20, Perfil.OPERADOR, grupos=[1])
OP_DE_FORA = usuario(21, Perfil.OPERADOR, grupos=[2])
ADMIN = usuario(30, Perfil.ADMINISTRADOR)


def test_papeis():
    assert [p.eh_operador(u) for u in (DONO, OP_DA_EQUIPE, ADMIN)] == [False, True, True]
    assert [p.pode_administrar(u) for u in (DONO, OP_DA_EQUIPE, ADMIN)] == [False, False, True]
    assert [p.pode_ver_visao_geral(u) for u in (OP_DE_FORA, ADMIN)] == [False, True]


@pytest.mark.parametrize("quem,esperado", [
    (DONO, True), (OUTRO, False), (OP_DA_EQUIPE, True), (OP_DE_FORA, True), (ADMIN, True),
])
def test_pode_ver_chamado(quem, esperado):
    assert p.pode_ver_chamado(chamado(), quem) is esperado


def test_aprovador_ve_mas_nao_e_dono():
    c = chamado(aprovadores=[OUTRO.id])
    assert p.pode_ver_chamado(c, OUTRO) is True
    assert p.pode_ver_chamado(chamado(), OUTRO) is False


@pytest.mark.parametrize("quem,aberto,encerrado", [
    (DONO, True, False), (OUTRO, False, False),
    (OP_DA_EQUIPE, True, True), (OP_DE_FORA, True, True), (ADMIN, True, True),
])
def test_pode_editar_chamado(quem, aberto, encerrado):
    assert p.pode_editar_chamado(chamado(), quem) is aberto
    assert p.pode_editar_chamado(chamado(situacao=ENCERRADO), quem) is encerrado


def test_conteudo_interno_so_para_operador():
    privada, publica = NS(publica=False), NS(publica=True)
    assert [p.pode_ver_interacao(privada, u) for u in (DONO, OP_DE_FORA, ADMIN)] == [False, True, True]
    assert all(p.pode_ver_interacao(publica, u) for u in (DONO, OUTRO, OP_DA_EQUIPE))
    assert p.pode_ver_conteudo_interno(DONO) is False


def test_lista_e_detalhe_usam_a_mesma_regra(client):
    """Via API: o que aparece na lista abre no detalhe, e o que não aparece dá 404 (solicitante e operadores)."""
    corpo = {"auto_categoria_id": 2, "descricao": "Caixa 2 não abre"}
    do_operador = client.post("/api/chamados", json=corpo, headers={"X-Usuario-Id": "2"}).json()["id"]
    da_loja = client.post("/api/chamados", json=corpo, headers={"X-Usuario-Id": "3"}).json()["id"]
    for uid in ("1", "2", "3"):
        h = {"X-Usuario-Id": uid}
        na_lista = {c["id"] for c in client.get("/api/chamados", params={"aba": "todos"}, headers=h).json()["itens"]}
        abre = {i for i in (do_operador, da_loja) if client.get(f"/api/chamados/{i}", headers=h).status_code == 200}
        assert na_lista & {do_operador, da_loja} == abre
