from sqlalchemy import select

from app.scripts.importar_desk import importar
from app.models import AutoCategoria, CampoExtra, Categoria


def _ac(chave, assunto, grupo="Sistemas", tipo="SOLICITAR", **extra):
    return {
        "Chave": chave, "Assunto": assunto, "Impacto": "000001", "Urgencia": "000003",
        "CodGrupo": f'[{{ "1" : "{grupo}" }}]',
        "CodProblema": '[{ "9" : "TI - PAROU DE FUNCIONAR - IMPRESSORA" }]',
        "CodProblemaTipo": f'[{{ "2" : "{tipo}" }}]',
        "TipoOcorrencia": '[{ "3" : "Incidente" }]', "CCatalogo": '[{ "4" : "Lojas" }]', "Portal": "on",
        **extra,
    }


DADOS = {
    "detalhes": {
        "100": _ac(100, "IMPRESSORA - INOPERANTE", ObrigarAnexos="on", ObsImportante="Diga o modelo."),
        "101": _ac(101, "Impressora - inoperante", grupo="Redes Lojas"),
        "102": _ac(102, "SÓ OPERADOR", Portal=""),
    },
    "campos_por_assunto": {
        "100": {"permitidos": [7, 8, 99], "ordem": {"7": 1, "8": 0}},
    },
    "campos_detalhe": {
        "7": {"Nome": "Setor", "Lista": '[{ "A" : "A" },{ "B" : "B" }]', "Mascara": "", "Obrig": "on"},
        "8": {"Nome": "Quantidade", "Lista": "", "Mascara": "[number]"},
    },
}


def test_importa_assuntos_e_campos(db):
    db.add(Categoria(nome="TI - PAROU DE FUNCIONAR"))
    db.flush()
    r = importar(db, DADOS)
    ac = db.scalar(select(AutoCategoria).where(AutoCategoria.assunto == "IMPRESSORA - INOPERANTE"))
    assert (ac.impacto, ac.urgencia) == (3, 1)  # no Desk 000001 é Alta
    assert ac.grupo.nome == "Sistemas" and ac.categoria.nome == "TI - PAROU DE FUNCIONAR"
    assert ac.sub_categoria.nome == "IMPRESSORA" and ac.tipo.nome == "SOLICITAR"
    assert ac.exige_anexo and ac.descricao == "Diga o modelo." and [c.nome for c in ac.catalogos] == ["Lojas"]
    assert [c.nome for c in ac.campos_ativos] == ["Quantidade", "Setor"]
    setor = db.scalar(select(CampoExtra).where(CampoExtra.nome == "Setor"))
    assert setor.tipo == "L" and setor.opcoes == "A\nB" and setor.obrigatorio
    # assunto repetido ganha a equipe no nome; fora do portal fica inativo
    assert db.scalar(select(AutoCategoria).where(AutoCategoria.assunto == "Impressora - inoperante (Redes Lojas)"))
    assert not db.scalar(select(AutoCategoria).where(AutoCategoria.assunto == "SÓ OPERADOR")).ativo
    assert any("99" in a for a in r["avisos"])


def test_rodar_de_novo_nao_duplica(db):
    importar(db, DADOS)
    antes = (len(db.scalars(select(AutoCategoria)).all()), len(db.scalars(select(CampoExtra)).all()))
    importar(db, DADOS)
    assert (len(db.scalars(select(AutoCategoria)).all()), len(db.scalars(select(CampoExtra)).all())) == antes
