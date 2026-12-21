"""Banco de DEMONSTRAÇÃO que imita o DW / BPM, para a IA investigar.

Cria ``dw_demo.db`` (SQLite) com datas relativas a hoje, simulando:
- etl_execucao: execuções das cargas. A carga VENDAS_DIARIAS de hoje às 03h FALHOU
  (tempo esgotado na conexão com o Linx), como já tinha acontecido há 20 e 50 dias;
- controle_carga: quando cada tabela foi atualizada pela última vez;
- fato_vendas: vendas por dia e loja (param em anteontem);
- relatorio_envio: o relatório diário das 8h de hoje não saiu (esperando a carga);
- bpm_instancia / bpm_responsavel: um reembolso parado no Financeiro porque o
  aprovador está ausente (férias) e sem substituto.

Recria do zero a cada execução:  uv run python -m app.scripts.demo_dw
Horários no fuso de Brasília, como num DW de verdade.
"""

import sqlite3
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ARQUIVO = Path("dw_demo.db")
FUSO = ZoneInfo("America/Sao_Paulo")
ERRO_LINX = "Timeout expired: conexão com LINX_PROD (10.0.4.21:1433) excedeu 600s"

ESTRUTURA = """
CREATE TABLE etl_execucao (
    id INTEGER PRIMARY KEY, rotina TEXT NOT NULL, inicio TEXT NOT NULL, fim TEXT,
    status TEXT NOT NULL,          -- SUCESSO, FALHA, EM_EXECUCAO
    linhas_carregadas INTEGER, mensagem TEXT);
CREATE TABLE controle_carga (
    tabela TEXT PRIMARY KEY, rotina TEXT NOT NULL, ultima_atualizacao TEXT NOT NULL, dados_ate TEXT NOT NULL);
CREATE TABLE fato_vendas (
    data TEXT NOT NULL, loja TEXT NOT NULL, canal TEXT NOT NULL, valor_total REAL NOT NULL, cupons INTEGER NOT NULL);
CREATE TABLE relatorio_envio (
    id INTEGER PRIMARY KEY, relatorio TEXT NOT NULL, agendado_para TEXT NOT NULL,
    status TEXT NOT NULL,          -- ENVIADO, NAO_ENVIADO, ERRO
    destinatarios INTEGER, mensagem TEXT);
CREATE TABLE bpm_instancia (
    id INTEGER PRIMARY KEY, fluxo TEXT NOT NULL, loja TEXT NOT NULL, etapa_atual TEXT NOT NULL,
    responsavel_login TEXT, na_etapa_desde TEXT NOT NULL, situacao TEXT NOT NULL);
CREATE TABLE bpm_responsavel (
    login TEXT PRIMARY KEY, etapa TEXT NOT NULL, ausente_de TEXT, ausente_ate TEXT, substituto_login TEXT);
"""

LOJAS = ["001 - Loja Teste 01", "002 - Loja Centro", "003 - Loja Cidade Jardim"]


def _t(d: date, h: int, m: int = 0) -> str:
    return datetime(d.year, d.month, d.day, h, m).strftime("%Y-%m-%d %H:%M:%S")


def criar(arquivo: Path = ARQUIVO, hoje: date | None = None) -> None:
    hoje = hoje or datetime.now(FUSO).date()
    if arquivo.exists():
        arquivo.unlink()
    con = sqlite3.connect(arquivo)
    con.executescript(ESTRUTURA)
    falhas_vendas = {hoje, hoje - timedelta(days=20), hoje - timedelta(days=50)}

    execucoes, envios, vendas = [], [], []
    for atras in range(60, -1, -1):
        d = hoje - timedelta(days=atras)
        if d in falhas_vendas:
            execucoes.append(("VENDAS_DIARIAS", _t(d, 3), _t(d, 3, 10), "FALHA", 0, ERRO_LINX))
            if d != hoje:  # nos dias antigos alguém rodou de novo de manhã
                execucoes.append(("VENDAS_DIARIAS", _t(d, 9, 40), _t(d, 9, 52), "SUCESSO", 1840, "Execução manual"))
        else:
            execucoes.append(("VENDAS_DIARIAS", _t(d, 3), _t(d, 3, 12), "SUCESSO", 1800 + atras * 3, None))
        execucoes.append(("ESTOQUE_LOJAS", _t(d, 6), _t(d, 6, 5), "SUCESSO", 52_000, None))
        execucoes.append(("ECOMMERCE_PEDIDOS", _t(d, 4), _t(d, 4, 3), "SUCESSO", 310, None))
        if d == hoje:
            envios.append(("Relatório diário de vendas", _t(d, 8), "NAO_ENVIADO", 0,
                           "Aguardando a carga VENDAS_DIARIAS do dia (dependência não concluída)"))
        else:
            envios.append(("Relatório diário de vendas", _t(d, 10, 15) if d in falhas_vendas else _t(d, 8), "ENVIADO", 42, None))
        if atras >= 2:  # a carga de hoje falhou: as vendas vão só até anteontem
            for i, loja in enumerate(LOJAS):
                vendas.append((d.isoformat(), loja, "LOJA", round(18_000 + i * 2_500 + (atras % 7) * 900, 2), 140 + i * 20))
            vendas.append((d.isoformat(), "E-COMMERCE", "ONLINE", round(9_500 + (atras % 5) * 700, 2), 75))

    con.executemany("INSERT INTO etl_execucao (rotina, inicio, fim, status, linhas_carregadas, mensagem) VALUES (?,?,?,?,?,?)", execucoes)
    con.executemany("INSERT INTO relatorio_envio (relatorio, agendado_para, status, destinatarios, mensagem) VALUES (?,?,?,?,?)", envios)
    con.executemany("INSERT INTO fato_vendas VALUES (?,?,?,?,?)", vendas)
    ontem, anteontem = hoje - timedelta(days=1), hoje - timedelta(days=2)
    con.executemany("INSERT INTO controle_carga VALUES (?,?,?,?)", [
        ("fato_vendas", "VENDAS_DIARIAS", _t(ontem, 3, 12), anteontem.isoformat()),
        ("fato_estoque", "ESTOQUE_LOJAS", _t(hoje, 6, 5), hoje.isoformat()),
        ("fato_pedidos_ecommerce", "ECOMMERCE_PEDIDOS", _t(hoje, 4, 3), ontem.isoformat()),
    ])

    segunda = hoje - timedelta(days=hoje.weekday() or 7)  # última segunda-feira (antes de hoje)
    con.executemany("INSERT INTO bpm_instancia VALUES (?,?,?,?,?,?,?)", [
        (4821, "Reembolso de despesas", "001 - Loja Teste 01", "Aprovação Financeiro", "financeiro.aprovador1", _t(segunda, 10, 22), "AGUARDANDO"),
        (4830, "Reembolso de despesas", "003 - Loja Cidade Jardim", "Aprovação Financeiro", "financeiro.aprovador1", _t(segunda, 15, 5), "AGUARDANDO"),
        (4835, "Solicitação de compra", "002 - Loja Centro", "Aprovação Gerente", "gerente.regional2", _t(hoje, 9), "AGUARDANDO"),
        (4790, "Reembolso de despesas", "002 - Loja Centro", "Concluído", None, _t(hoje - timedelta(days=9), 11), "CONCLUIDO"),
    ])
    con.executemany("INSERT INTO bpm_responsavel VALUES (?,?,?,?,?)", [
        ("financeiro.aprovador1", "Aprovação Financeiro", (segunda - timedelta(days=2)).isoformat(), (hoje + timedelta(days=15)).isoformat(), None),
        ("financeiro.aprovador2", "Aprovação Financeiro", None, None, None),
        ("gerente.regional2", "Aprovação Gerente", None, None, None),
    ])
    con.commit()
    con.close()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    criar()
    print(f"Banco de demonstração criado em {ARQUIVO.resolve()}")
