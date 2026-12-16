import re
from datetime import datetime

from sqlalchemy import func, select

from app import seed
from app.codigo_chamado import BRASILIA, gerar_codigo
from app.models import (
    AutoCategoria,
    Canal,
    Categoria,
    Chamado,
    MatrizPrioridade,
    Perfil,
    SituacaoStatus,
    Status,
    TipoOcorrencia,
    Usuario,
)


def contar(db, modelo):
    return db.scalar(select(func.count()).select_from(modelo))


def test_seed_carrega_os_cadastros_do_desk(db):
    assert seed.carregar(db) is True

    assert contar(db, Status) == 10
    assert contar(db, MatrizPrioridade) == 9
    assert contar(db, Canal) == 5
    assert contar(db, TipoOcorrencia) == 6
    assert contar(db, Categoria) == 10
    assert contar(db, AutoCategoria) == 5
    assert db.scalars(select(Status).where(Status.inicial)).one().nome == "Aguardando Atendimento"


def test_seed_nao_duplica(db):
    seed.carregar(db)
    assert seed.carregar(db) is False
    assert contar(db, Status) == 10


def test_enums_gravados_como_letra(db):
    seed.carregar(db)
    operador = db.scalars(select(Usuario).where(Usuario.email == "operador@exemplo.com")).one()
    assert operador.perfil is Perfil.OPERADOR
    assert [g.nome for g in operador.grupos] == ["Sistemas"]

    resolvido = db.scalars(select(Status).where(Status.nome == "Resolvido")).one()
    assert resolvido.situacao is SituacaoStatus.FINALIZADO and resolvido.encerra


def test_codigo_formato_e_sequencia(db):
    dez_2026 = datetime(2026, 12, 14, 10, 0, tzinfo=BRASILIA)
    a = gerar_codigo(db, dez_2026)
    b = gerar_codigo(db, dez_2026)
    assert re.fullmatch(r"\d{4}-\d{6}", a)
    assert (a, b) == ("1226-000001", "1226-000002")


def test_codigo_reinicia_no_ano_novo(db):
    gerar_codigo(db, datetime(2026, 12, 31, 23, 0, tzinfo=BRASILIA))
    assert gerar_codigo(db, datetime(2027, 1, 1, 8, 0, tzinfo=BRASILIA)) == "0127-000001"


def test_grava_chamado_completo(db):
    seed.carregar(db)
    loja = db.scalars(select(Usuario).where(Usuario.perfil == Perfil.SOLICITANTE)).first()
    ac = db.scalars(select(AutoCategoria).where(AutoCategoria.assunto.like("%CAIXAS%"))).one()
    inicial = db.scalars(select(Status).where(Status.inicial)).one()
    portal = db.scalars(select(Canal).where(Canal.nome == "Portal do Solicitante")).one()

    chamado = Chamado(
        codigo=gerar_codigo(db), solicitante=loja, aberto_por=loja, unidade_id=loja.unidade_id,
        canal=portal, assunto=ac.assunto, descricao="Caixa 2 não abre", auto_categoria=ac,
        grupo=ac.grupo, impacto=ac.impacto, urgencia=ac.urgencia, prioridade_id=1, status=inicial,
    )
    db.add(chamado)
    db.commit()

    salvo = db.get(Chamado, chamado.id)
    assert salvo.versao  # gerado pelo banco
    assert salvo.grupo.nome == "Redes Lojas"
    assert salvo.operador is None  # na fila
