"""Garante que os modelos (código) batem com database/001_schema.sql:
mesmas tabelas, colunas, tipos e NULL/NOT NULL. Não precisa de SQL Server rodando.
"""

import re
from pathlib import Path

import pytest
import sqlglot
from sqlalchemy.dialects import mssql
from sqlglot import exp

from app.models import Base

SCRIPT = Path(__file__).resolve().parents[2] / "database" / "001_schema.sql"
DIALETO = mssql.dialect()

# Formas diferentes de escrever o mesmo tipo
SINONIMOS = {"integer": "int", "datetime2(0)": "datetime2(0)", "nvarchar(max)": "nvarchar(max)"}


def _normalizar(tipo: str) -> str:
    t = tipo.lower().replace(" ", "")
    t = re.sub(r"^integer", "int", t)
    t = t.replace("decimal", "numeric")
    return SINONIMOS.get(t, t)


def _ler_script() -> dict[str, dict[str, tuple[str, bool]]]:
    """{ 'desk.Tabela': { 'Coluna': (tipo, aceita_null) } }"""
    sql = SCRIPT.read_text(encoding="utf-8")
    tabelas = {}
    for lote in re.split(r"^\s*GO\s*$", sql, flags=re.M | re.I):
        pos = lote.upper().find("CREATE TABLE")
        if pos < 0:
            continue
        arvore = sqlglot.parse_one(lote[pos:], read="tsql")
        tabela = arvore.find(exp.Table)
        colunas = {}
        for col in arvore.find_all(exp.ColumnDef):
            tipos = {type(c.kind): c.kind for c in col.constraints}
            nn = tipos.get(exp.NotNullColumnConstraint)
            if nn is not None:
                aceita_null = bool(nn.args.get("allow_null"))
            else:
                # sem NULL/NOT NULL explícito: PK, identity e rowversion são NOT NULL
                aceita_null = exp.PrimaryKeyColumnConstraint not in tipos
            colunas[col.name] = (_normalizar(col.kind.sql("tsql")), aceita_null)
        tabelas[f"{tabela.db}.{tabela.name}"] = colunas
    return tabelas


SCRIPT_TABELAS = _ler_script()
MODELO_TABELAS = Base.metadata.tables


def test_script_e_modelos_foram_lidos():
    # Evita que os outros testes passem "vazios" se a leitura falhar
    assert len(SCRIPT_TABELAS) == 36
    assert len(MODELO_TABELAS) == 36


def test_mesmas_tabelas():
    assert set(MODELO_TABELAS) == set(SCRIPT_TABELAS)


@pytest.mark.parametrize("nome_tabela", sorted(MODELO_TABELAS))
def test_colunas_tipos_e_nulidade(nome_tabela):
    tabela = MODELO_TABELAS[nome_tabela]
    script = SCRIPT_TABELAS.get(nome_tabela, {})
    erros = []

    for col in tabela.columns:
        if col.name not in script:
            erros.append(f"{col.name}: existe no código, não no script")
            continue
        tipo_sql, null_sql = script[col.name]
        tipo_codigo = _normalizar(str(col.type.compile(dialect=DIALETO)))
        if tipo_codigo != tipo_sql:
            erros.append(f"{col.name}: tipo código '{tipo_codigo}' x script '{tipo_sql}'")
        if col.nullable != null_sql:
            erros.append(f"{col.name}: código {'NULL' if col.nullable else 'NOT NULL'} "
                         f"x script {'NULL' if null_sql else 'NOT NULL'}")

    for nome in script.keys() - {c.name for c in tabela.columns}:
        erros.append(f"{nome}: existe no script, não no código")

    assert not erros, "\n".join(erros)
