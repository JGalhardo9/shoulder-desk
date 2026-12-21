"""Chamados de exemplo da Engenharia de Dados para demonstrar a sugestão da IA.

Cria 9 chamados já resolvidos (com a solução na conversa) e 2 em aberto, parecidos
com eles. Só para o banco de testes. Pode rodar de novo: o que já existe é pulado.

    uv run python -m app.scripts.demo_ia
"""

import sys
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

import app.api  # noqa: F401  (carrega as rotas antes dos schemas, evita import circular)
from app.config import get_settings
from app.db import criar_engine
from app.models import AutoCategoria, Causa, Chamado, Grupo, Status, Usuario
from app.models.base import agora_utc
from app.models.enums import TipoCampo
from app.schemas.chamados import ChamadoCriar, InteracaoCriar
from app.services import chamados as regras

# (dias atrás, assunto do catálogo, campos, descrição, solução, causa)
RESOLVIDOS = [
    (50, "BI - Dados desatualizados", {"Qual painel ou relatório?": "Vendas Diárias"},
     "O painel de Vendas Diárias está mostrando os dados de anteontem. Ontem não apareceu nada.",
     "A carga noturna de vendas (rotina VENDAS_DIARIAS, 3h) falhou por tempo esgotado na conexão com o Linx. "
     "Rodamos a carga de novo às 9h40 e o painel voltou ao normal.", "Falha Sistêmica"),
    (41, "BI - Dados desatualizados", {"Qual painel ou relatório?": "Estoque por Loja"},
     "O estoque da loja no painel não bate com o Linx de hoje.",
     "A carga de estoque roda às 6h. O Linx fechou o movimento da loja depois disso, então o painel só mostra "
     "amanhã. Recarregamos agora e orientamos a loja.", "Esclarecimento de Dúvidas"),
    (35, "BI - Número errado no painel", {"Qual painel ou relatório?": "Metas"},
     "A meta da loja aparece zerada no painel de Metas do mês.",
     "A planilha de metas do mês ainda não tinha sido enviada pelo Comercial. Carregamos assim que chegou.",
     "Falha Operacional"),
    (28, "BI - Painel não abre ou dá erro", {"Qual painel ou relatório?": "Vendas Diárias"},
     "Ao abrir o painel aparece 'Sessão expirada' e não sai disso.",
     "A licença do usuário no servidor do BI tinha vencido. Renovamos o acesso; pedir para sair e entrar de novo.",
     "Falha Sistêmica"),
    (20, "BI - Relatório por e-mail não chegou ou veio errado", {"Qual painel ou relatório?": "Relatório diário de vendas"},
     "O relatório diário de vendas das 8h não chegou no meu e-mail hoje.",
     "O envio do relatório depende da carga de vendas, que atrasou de novo por tempo esgotado na conexão com o Linx. "
     "Rodamos a carga e reenviamos o relatório às 10h15.", "Falha Sistêmica"),
    (14, "BPM - Fluxo não chegou no destino", {"Qual fluxo do BPM?": "Reembolso de despesas"},
     "Meu pedido de reembolso está parado na etapa do financeiro há 4 dias.",
     "O aprovador do financeiro estava de férias e sem substituto no BPM. Cadastramos o substituto e o fluxo andou.",
     "Falha Operacional"),
    (9, "BPM - Fluxo não abre ou trava no preenchimento", {"Qual fluxo do BPM?": "Solicitação de compra"},
     "O formulário de solicitação de compra trava quando anexo a nota fiscal.",
     "O anexo tinha 18 MB e o limite do BPM é 10 MB. Orientamos a compactar o PDF; funcionou.",
     "Esclarecimento de Dúvidas"),
    (6, "BI - Dados desatualizados", {"Qual painel ou relatório?": "Vendas Diárias"},
     "O painel de vendas não tem as vendas do e-commerce de ontem.",
     "O arquivo do parceiro do e-commerce chegou às 10h, depois da carga. Reprocessamos a carga às 11h.",
     "Falha Sistêmica"),
    (3, "BI - Número errado no painel", {"Qual painel ou relatório?": "Vendas Diárias"},
     "O ticket médio da loja no painel está bem diferente do que aparece no Linx.",
     "O painel desconta as trocas como venda negativa e o Linx não. Os dois estão certos; explicamos a regra à loja.",
     "Esclarecimento de Dúvidas"),
]

ABERTOS = [
    ("BI - Dados desatualizados", {"Qual painel ou relatório?": "Vendas Diárias"},
     "Bom dia! O painel de Vendas Diárias ainda está com os números de anteontem, e o relatório das 8h "
     "também não chegou no meu e-mail. Preciso para a reunião das 11h."),
    ("BPM - Fluxo não chegou no destino", {"Qual fluxo do BPM?": "Reembolso de despesas"},
     "Meu reembolso está parado na etapa do financeiro desde segunda-feira. Alguém pode ver?"),
]


def _campos(ac: AutoCategoria, dados: dict[str, str]) -> dict[int, str]:
    """Preenche os campos do assunto: os informados e, nos obrigatórios que faltarem, um valor qualquer."""
    respostas = {}
    for ligacao in ac.campos:
        campo = ligacao.campo
        if campo.nome in dados:
            respostas[campo.id] = dados[campo.nome]
        elif campo.obrigatorio:
            opcoes = [o for o in (campo.opcoes or "").splitlines() if o.strip()]
            respostas[campo.id] = opcoes[0] if campo.tipo == TipoCampo.LISTA and opcoes else "Não informado"
    return respostas


def criar(db: Session) -> None:
    grupo = db.scalar(select(Grupo).where(Grupo.nome == "Engenharia de Dados"))
    assuntos = {a.assunto: a for a in db.scalars(select(AutoCategoria).where(AutoCategoria.grupo_id == grupo.id))}
    loja = db.scalar(select(Usuario).where(Usuario.perfil == "S", Usuario.unidade_id.is_not(None)).order_by(Usuario.id))
    operador = db.get(Usuario, 1)
    resolvido = db.scalar(select(Status).where(Status.nome == "Resolvido"))
    causas = {c.nome: c for c in db.scalars(select(Causa))}
    ja_existe = set(db.scalars(select(Chamado.descricao).where(Chamado.grupo_id == grupo.id)))

    def abrir(assunto: str, campos: dict[str, str], descricao: str) -> Chamado | None:
        if descricao in ja_existe:
            return None
        ac = assuntos[assunto]
        return regras.abrir_chamado(db, ChamadoCriar(auto_categoria_id=ac.id, descricao=descricao, campos_extras=_campos(ac, campos)), loja)

    novos = 0
    for dias, assunto, campos, descricao, solucao, causa in RESOLVIDOS:
        chamado = abrir(assunto, campos, descricao)
        if chamado is None:
            continue
        regras.registrar_interacao(db, chamado, InteracaoCriar(texto=solucao, status_id=resolvido.id, causa_id=causas[causa].id), operador)
        quando = agora_utc() - timedelta(days=dias)
        chamado.criado_em, chamado.resolvido_em = quando, quando + timedelta(hours=3)
        for i in chamado.interacoes:
            i.criado_em = quando + timedelta(hours=3)
        db.commit()
        novos += 1
        print(f"resolvido  {chamado.codigo}  {assunto}")
    for assunto, campos, descricao in ABERTOS:
        chamado = abrir(assunto, campos, descricao)
        if chamado is not None:
            novos += 1
            print(f"em aberto  {chamado.codigo}  {assunto}  (id {chamado.id})")
    print(f"{novos} chamado(s) criado(s)." if novos else "Nada a fazer: os exemplos já existem.")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    config = get_settings()
    if not config.usa_sqlite:
        sys.exit("Só para o banco de testes (SQLite).")
    with Session(criar_engine(config.database_url)) as sessao:
        criar(sessao)
