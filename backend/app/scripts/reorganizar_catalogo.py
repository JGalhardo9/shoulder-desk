"""Reorganiza os assuntos (auto-categorias) de uma área: menos itens, nomes claros.

Cada assunto novo junta um ou mais assuntos antigos do Desk. O primeiro antigo da mesma área
que existir é reaproveitado (renomeado), assim os chamados que já apontam para ele continuam
ligados ao assunto novo; os outros antigos são desativados (não somem: o histórico continua).
Pode rodar de novo sem estragar nada. Os planos de cada área estão em app/scripts/planos_catalogo.py.

    uv run python -m app.scripts.reorganizar_catalogo todas                 # mostra o plano
    uv run python -m app.scripts.reorganizar_catalogo sistemas --aplicar    # grava uma área
"""

from __future__ import annotations

import sys
import unicodedata
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AutoCategoria, AutoCategoriaCampoExtra, CampoExtra, Categoria, Grupo, TipoOcorrencia
from app.models.enums import TipoCampo


@dataclass
class Campo:
    """Pergunta do formulário. Se já existe um campo com este nome, ele é reaproveitado como está."""

    nome: str
    tipo: TipoCampo = TipoCampo.TEXTO
    obrigatorio: bool = False
    ajuda: str | None = None
    opcoes: list[str] | None = None  # tipo lista


@dataclass
class Assunto:
    secao: str  # vira a Categoria e o título do grupo na tela de abrir chamado
    nome: str
    ocorrencia: str  # Incidente, Problema, Requisição de Serviço, Requisição de Acesso
    descricao: str | None  # orientação ao solicitante; None mantém a que já existe
    de: list[str]  # assuntos antigos (texto do Desk) que este substitui; podem ser de outra área
    campos: list[Campo] | None = field(default_factory=list)  # None mantém os campos atuais


@dataclass
class Plano:
    area: str
    assuntos: list[Assunto]


def _chave(texto: str) -> str:
    sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return " ".join(sem_acento.casefold().split())


def nome_completo(a: Assunto) -> str:
    # " - " separa seção e assunto na tela de abrir chamado
    return f"{a.secao} - {a.nome}"


def validar(planos: list[Plano]) -> list[str]:
    """Erros de escrita dos planos (nome com " - ", assunto antigo em dois lugares...)."""
    erros: list[str] = []
    vistos: dict[str, str] = {}
    novos: set[str] = set()
    for p in planos:
        for a in p.assuntos:
            if " - " in a.secao or " - " in a.nome:
                erros.append(f"'{nome_completo(a)}': não use ' - ' dentro da seção ou do nome")
            if _chave(nome_completo(a)) in novos:
                erros.append(f"'{nome_completo(a)}' aparece duas vezes")
            novos.add(_chave(nome_completo(a)))
            for antigo in a.de:
                if _chave(antigo) in vistos:
                    erros.append(f"'{antigo}' está em '{vistos[_chave(antigo)]}' e em '{nome_completo(a)}'")
                vistos[_chave(antigo)] = nome_completo(a)
    return erros


def _obter_campo(db: Session, c: Campo) -> CampoExtra:
    campo = db.scalars(select(CampoExtra).where(CampoExtra.nome == c.nome).order_by(CampoExtra.id)).first()
    if campo is None:
        campo = CampoExtra(nome=c.nome, tipo=c.tipo, obrigatorio=c.obrigatorio, ajuda=c.ajuda, ativo=True,
                           opcoes="\n".join(c.opcoes) if c.opcoes else None)
        db.add(campo)
        db.flush()
    return campo


def _obter_categoria(db: Session, nome: str) -> Categoria:
    cat = db.scalar(select(Categoria).where(Categoria.nome == nome))
    if cat is None:
        cat = Categoria(nome=nome, ativo=True)
        db.add(cat)
        db.flush()
    cat.ativo = True
    return cat


def aplicar(db: Session, plano: Plano, gravar: bool = False, previstos: set[str] | None = None) -> list[str]:
    """Reorganiza a área. Devolve o relatório (uma linha por ação). Só grava com gravar=True.

    previstos: assuntos antigos que outros planos juntam (não são avisados como "fora do plano").
    """
    grupo = db.scalar(select(Grupo).where(Grupo.nome == plano.area))
    if grupo is None:
        raise ValueError(f"Área '{plano.area}' não encontrada.")
    da_area = list(db.scalars(select(AutoCategoria).where(AutoCategoria.grupo_id == grupo.id)))
    por_nome = {_chave(a.assunto): a for a in db.scalars(select(AutoCategoria))}
    ocorrencias = {_chave(o.nome): o for o in db.scalars(select(TipoOcorrencia))}

    relatorio: list[str] = [f"### {plano.area}"]
    usados: set[int] = set()
    for novo in plano.assuntos:
        nome = nome_completo(novo)
        faltam = [n for n in novo.de if _chave(n) not in por_nome]
        antigos = [por_nome[_chave(n)] for n in novo.de if _chave(n) in por_nome]
        atual = por_nome.get(_chave(nome))
        if atual is not None and atual.grupo_id != grupo.id:
            raise ValueError(f"O assunto '{nome}' já existe em outra área.")
        # só um assunto da própria área é reaproveitado; os de outra área são só juntados
        alvo = atual or next((a for a in antigos if a.grupo_id == grupo.id), None)
        juntar = [a for a in antigos if a is not alvo]

        if alvo is None:
            relatorio.append(f"+ cria   {nome}")
        elif alvo.assunto != nome:
            relatorio.append(f"~ renomeia  {alvo.assunto}  ->  {nome}")
        else:
            relatorio.append(f"= mantém {nome}")
        for a in juntar:
            if a.ativo:
                outra = "" if a.grupo_id == grupo.id else " [de outra área]"
                relatorio.append(f"    - desativa (juntado){outra} {a.assunto}")
        if atual is None:  # já reorganizado: os antigos foram renomeados, não faltam
            for n in faltam:
                relatorio.append(f"    ? não achei: {n}")

        if not gravar:
            if alvo is not None:
                usados.add(alvo.id)
            usados.update(a.id for a in juntar)
            continue

        ocorrencia = ocorrencias.get(_chave(novo.ocorrencia))
        if ocorrencia is None:
            raise ValueError(f"Tipo de ocorrência '{novo.ocorrencia}' não encontrado.")
        categoria = _obter_categoria(db, novo.secao)
        if alvo is None:
            alvo = AutoCategoria(assunto=nome, grupo_id=grupo.id, categoria=categoria,
                                 tipo_ocorrencia=ocorrencia, impacto=1, urgencia=2)
            db.add(alvo)
        todos = [alvo, *juntar]
        alvo.assunto = nome
        if novo.descricao is not None:
            alvo.descricao = novo.descricao
        alvo.tipo_ocorrencia = ocorrencia
        alvo.categoria = categoria
        alvo.sub_categoria = None
        alvo.tipo = None
        alvo.ativo = True
        # mantém a prioridade do mais urgente que foi juntado e o anexo obrigatório se algum pedia
        alvo.impacto = max(a.impacto for a in todos if a.impacto is not None)
        alvo.urgencia = max(a.urgencia for a in todos if a.urgencia is not None)
        alvo.exige_anexo = any(a.exige_anexo for a in todos)
        # quem enxergava algum dos antigos continua enxergando o novo
        catalogos = {c.id: c for a in todos for c in a.catalogos}
        alvo.catalogos = list(catalogos.values())
        if novo.campos is not None:
            # reaproveita o vínculo que já existe (mesma chave) em vez de apagar e criar de novo
            ja = {v.campo_extra_id: v for v in alvo.campos}
            vinculos = []
            for i, c in enumerate(novo.campos, start=1):
                campo_id = _obter_campo(db, c).id
                v = ja.get(campo_id) or AutoCategoriaCampoExtra(campo_extra_id=campo_id)
                v.ordem = i
                vinculos.append(v)
            alvo.campos = vinculos
        for a in juntar:
            a.ativo = False
        db.flush()
        usados.add(alvo.id)
        usados.update(a.id for a in juntar)

    for a in da_area:
        if a.id not in usados and a.ativo and _chave(a.assunto) not in (previstos or set()):
            relatorio.append(f"! fora do plano (continua como está): {a.assunto}")
    if gravar:
        db.commit()
    return relatorio


def main(argv: list[str]) -> int:
    from app.scripts.planos_catalogo import PLANOS

    opcoes = [*PLANOS, "todas"]
    if not argv or argv[0] not in opcoes:
        print(f"Uso: python -m app.scripts.reorganizar_catalogo [{'|'.join(opcoes)}] [--aplicar]")
        return 2
    erros = validar(list(PLANOS.values()))
    if erros:
        print("Planos com erro:\n" + "\n".join(erros))
        return 1
    from app.db import SessionLocal

    gravar = "--aplicar" in argv
    previstos = {_chave(n) for p in PLANOS.values() for a in p.assuntos for n in a.de}
    escolhidos = list(PLANOS.values()) if argv[0] == "todas" else [PLANOS[argv[0]]]
    with SessionLocal() as db:
        for plano in escolhidos:
            for linha in aplicar(db, plano, gravar=gravar, previstos=previstos):
                print(linha)
            print()
    print("Aplicado." if gravar else "Só o plano: nada foi gravado. Use --aplicar para gravar.")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    sys.exit(main(sys.argv[1:]))
