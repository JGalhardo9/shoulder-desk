"""Reorganização dos assuntos de uma área (junta os antigos do Desk em poucos e claros)."""

from sqlalchemy import select

from app import seed
from app.models import AutoCategoria, Catalogo, Categoria, Grupo, TipoOcorrencia
from app.scripts.planos_catalogo import ENGENHARIA_DADOS, PLANOS
from app.scripts.reorganizar_catalogo import aplicar, nome_completo, validar

PD = "TI - PAROU DE FUNCIONAR - "


def _antigo(db, assunto, grupo, catalogo=None, urgencia=2):
    cat = db.scalar(select(Categoria)) or Categoria(nome="TI - PAROU DE FUNCIONAR")
    ac = AutoCategoria(assunto=assunto, grupo=grupo, categoria=cat, impacto=1, urgencia=urgencia,
                       tipo_ocorrencia=db.scalar(select(TipoOcorrencia)))
    if catalogo:
        ac.catalogos = [catalogo]
    db.add(ac)
    db.flush()
    return ac


def test_junta_assuntos_e_mantem_o_historico(db):
    seed.carregar(db)
    grupo = db.scalar(select(Grupo).where(Grupo.nome == "Engenharia de Dados"))
    lojas = Catalogo(nome="Lojas teste")
    db.add(lojas)
    abrir = _antigo(db, PD + "BPM - FALHA AO ABRIR", grupo)
    preencher = _antigo(db, PD + "BPM - FALHA NO PREENCHIMENTO", grupo, catalogo=lojas, urgencia=3)
    repetido = _antigo(db, PD + "BPM - FALHA AO ABRIR (BPM)", grupo)
    db.commit()

    plano = aplicar(db, ENGENHARIA_DADOS)  # só o plano: nada muda
    assert any("renomeia" in linha for linha in plano)
    assert abrir.assunto == PD + "BPM - FALHA AO ABRIR"

    aplicar(db, ENGENHARIA_DADOS, gravar=True)
    db.refresh(abrir)
    # o primeiro antigo é reaproveitado (os chamados dele continuam ligados)
    assert abrir.assunto == "BPM - Fluxo não abre ou trava no preenchimento"
    assert abrir.ativo and abrir.tipo_ocorrencia.nome == "Incidente" and abrir.categoria.nome == "BPM"
    assert abrir.urgencia == 3  # fica a mais urgente das juntadas
    assert [c.nome for c in abrir.catalogos] == ["Lojas teste"]  # quem via um antigo vê o novo
    assert [c.campo.nome for c in abrir.campos] == ["Qual fluxo do BPM?", "Contato telefônico"]
    assert not preencher.ativo and not repetido.ativo

    # rodar de novo não muda nada nem duplica
    aplicar(db, ENGENHARIA_DADOS, gravar=True)
    ativos = db.scalars(select(AutoCategoria.assunto).where(AutoCategoria.grupo_id == grupo.id, AutoCategoria.ativo)).all()
    assert sorted(ativos) == sorted(nome_completo(a) for a in ENGENHARIA_DADOS.assuntos)


def test_planos_bem_escritos():
    assert validar(list(PLANOS.values())) == []


def test_todos_os_planos_rodam_numa_base_vazia(db):
    seed.carregar(db)
    for plano in PLANOS.values():
        if db.scalar(select(Grupo).where(Grupo.nome == plano.area)) is not None:
            aplicar(db, plano, gravar=True)
    nomes = db.scalars(select(AutoCategoria.assunto).where(AutoCategoria.ativo)).all()
    assert "Linx Retaguarda - Linx não abre" in nomes
