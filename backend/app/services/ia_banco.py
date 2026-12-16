"""Consultas da IA nos bancos de dados da empresa: SÓ LEITURA.

A IA escreve um SELECT; antes de rodar, este módulo confere que:
- é UM comando só, e é uma consulta (SELECT, WITH ... SELECT, UNION);
- não grava nada (INSERT, UPDATE, DELETE, SELECT INTO, EXEC, CREATE...);
- não usa funções que acessam outros servidores (OPENROWSET, OPENQUERY...);
- só lê tabelas liberadas (quando há uma lista de tabelas liberadas para o banco).

Depois roda com limite de tempo e de linhas, dentro de uma transação que é desfeita.
Essas travas são a segunda linha de defesa: em produção, o login do banco
(``IA_BANCOS``) deve ser SOMENTE LEITURA e ver só o necessário.
"""

import time
from datetime import date, datetime
from decimal import Decimal
from functools import lru_cache
from typing import Any

import sqlglot
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlglot import exp

MAX_LINHAS = 50
MAX_TEXTO_CELULA = 200
TEMPO_MAXIMO = 15  # segundos por consulta

PROIBIDOS = (exp.Insert, exp.Update, exp.Delete, exp.Merge, exp.Into, exp.Create, exp.Drop, exp.Alter,
             exp.Command, exp.Use, exp.Set, exp.Transaction, exp.Commit, exp.Rollback)
FUNCOES_PROIBIDAS = {"openrowset", "opendatasource", "openquery", "openxml", "xp_cmdshell", "load_extension",
                     "readfile", "writefile"}


class ConsultaRecusada(ValueError):
    """O SQL não passou nas travas; a mensagem volta para a IA corrigir."""


def dialeto(url: str) -> str:
    return "tsql" if url.startswith("mssql") else "sqlite"


def _nome(t: exp.Table) -> str:
    return ".".join(p for p in (t.db, t.name) if p).lower()


def validar(sql: str, dialeto_sql: str, liberadas: list[str] | None = None) -> str:
    """Confere o SQL e devolve-o limpo. `liberadas` vazio/None = qualquer tabela que o login enxergue."""
    sql = (sql or "").strip().rstrip(";").strip()
    if not sql:
        raise ConsultaRecusada("Consulta vazia.")
    try:
        comandos = [c for c in sqlglot.parse(sql, read=dialeto_sql) if c is not None]
    except sqlglot.errors.ParseError as e:
        raise ConsultaRecusada(f"SQL inválido: {str(e).splitlines()[0]}") from None
    if len(comandos) != 1:
        raise ConsultaRecusada("Mande um comando só por vez.")
    consulta = comandos[0]
    if not isinstance(consulta, exp.Query):
        raise ConsultaRecusada("Só é permitido consultar (SELECT).")
    for no in consulta.walk():
        if isinstance(no, PROIBIDOS):
            raise ConsultaRecusada("Só é permitido consultar: nada que grave ou altere o banco.")
        if isinstance(no, exp.Func) and no.sql_name().lower() in FUNCOES_PROIBIDAS:
            raise ConsultaRecusada(f"A função {no.sql_name()} não é permitida.")
        if isinstance(no, exp.Anonymous) and str(no.this).lower() in FUNCOES_PROIBIDAS:
            raise ConsultaRecusada(f"A função {no.this} não é permitida.")
    if liberadas:
        ctes = {c.alias_or_name.lower() for c in consulta.find_all(exp.CTE)}
        permitidas = {t.lower() for t in liberadas}
        for tabela in consulta.find_all(exp.Table):
            nome = _nome(tabela)
            if nome in ctes or not tabela.name:
                continue
            if nome not in permitidas and tabela.name.lower() not in permitidas:
                raise ConsultaRecusada(f"A tabela {nome} não está liberada para a IA.")
    return sql


@lru_cache
def motor(url: str) -> Engine:
    if url.startswith("mssql"):
        # timeout = limite de cada consulta no pymssql
        return create_engine(url, connect_args={"timeout": TEMPO_MAXIMO, "login_timeout": 10}, pool_pre_ping=True)
    e = create_engine(url)

    @event.listens_for(e, "connect")
    def _somente_leitura(conexao, _):
        conexao.execute("PRAGMA query_only = ON")  # SQLite: recusa qualquer gravação

    return e


def _valor(v: Any) -> Any:
    if isinstance(v, datetime):
        return v.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, Decimal):
        return float(v)
    if isinstance(v, bytes):
        return "<binário>"
    if isinstance(v, str) and len(v) > MAX_TEXTO_CELULA:
        return v[:MAX_TEXTO_CELULA] + "…"
    return v


def executar(url: str, sql: str, liberadas: list[str] | None = None) -> dict[str, Any]:
    sql = validar(sql, dialeto(url), liberadas)
    e = motor(url)
    with e.connect() as conexao:
        bruta = conexao.connection.dbapi_connection
        if e.dialect.name == "sqlite":  # SQLite não tem timeout de consulta: interrompe pelo relógio
            limite = time.monotonic() + TEMPO_MAXIMO
            bruta.set_progress_handler(lambda: int(time.monotonic() > limite), 10_000)
        try:
            cursor = conexao.execute(text(sql))
            colunas = list(cursor.keys())
            linhas = cursor.fetchmany(MAX_LINHAS + 1)
        except Exception as erro:  # erro do banco (coluna errada, tempo esgotado...): volta para a IA
            raise ConsultaRecusada(f"O banco recusou a consulta: {str(erro).splitlines()[0][:300]}") from None
        finally:
            if e.dialect.name == "sqlite":
                bruta.set_progress_handler(None, 0)
            conexao.rollback()
    return {
        "colunas": colunas,
        "linhas": [[_valor(v) for v in linha] for linha in linhas[:MAX_LINHAS]],
        "cortado": len(linhas) > MAX_LINHAS,
    }


def estrutura(url: str, filtro: str = "", liberadas: list[str] | None = None, limite: int = 30) -> list[dict[str, Any]]:
    """Tabelas e colunas que a IA pode consultar (para ela saber o que existe)."""
    insp = inspect(motor(url))
    esquemas = [None] if dialeto(url) == "sqlite" else [s for s in insp.get_schema_names()
                                                        if s not in ("sys", "INFORMATION_SCHEMA", "guest")]
    permitidas = {t.lower() for t in liberadas or []}
    tabelas = []
    for esquema in esquemas:
        for nome in [*insp.get_table_names(schema=esquema), *insp.get_view_names(schema=esquema)]:
            completo = f"{esquema}.{nome}" if esquema else nome
            if permitidas and completo.lower() not in permitidas and nome.lower() not in permitidas:
                continue
            if filtro and filtro.lower() not in completo.lower():
                continue
            colunas = [f"{c['name']} {c['type']}" for c in insp.get_columns(nome, schema=esquema)]
            tabelas.append({"tabela": completo, "colunas": colunas})
            if len(tabelas) >= limite:
                return tabelas
    return tabelas
