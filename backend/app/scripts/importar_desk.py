"""Importa do Desk Manager as auto-categorias (assuntos) e os campos extras.

Uso:  uv run python -m app.scripts.importar_desk caminho/desk_autocategorias.json

O arquivo vem da leitura (só leitura) das telas Auto-Categorias e Campos Extras do Desk:
  lista               /AutoCategorias/lista
  detalhes            /AutoCategorias            (um por assunto)
  campos_por_assunto  /AutoCategorias/camposExtras
  campos_detalhe      /CampoExtra                (um por campo)

Pode rodar de novo: o que já existe (mesmo nome) é atualizado, nada é duplicado.
Assuntos que existem só no ShoulderDesk não são mexidos.
"""

from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AutoCategoria,
    AutoCategoriaCampoExtra,
    CampoExtra,
    Catalogo,
    Categoria,
    Grupo,
    SubCategoria,
    Tipo,
    TipoOcorrencia,
)
from app.models.enums import TipoCampo

# no Desk: 000001 = Alta, 000002 = Média, 000003 = Baixa
NIVEL = {"000001": 3, "000002": 2, "000003": 1}
OCORRENCIA_PADRAO = "Requisição de Serviço"
CATEGORIA_PADRAO = "Sem categoria"


def _pares(valor: str | None) -> list[tuple[str, str]]:
    """'[{ "000051" : "Cabine Fiscal" }]' -> [("000051", "Cabine Fiscal")]"""
    if not valor or valor == "[]":
        return []
    return [next(iter(o.items())) for o in json.loads(valor)]


def _nome(valor: str | None) -> str | None:
    p = _pares(valor)
    return p[0][1].strip() if p else None


def _chave(texto: str) -> str:
    return " ".join(texto.split()).casefold()


class _Cadastro:
    """Acha pelo nome (sem diferenciar maiúsculas) ou cria."""

    def __init__(self, db: Session, modelo, criados: Counter):
        self.db, self.modelo, self.criados = db, modelo, criados
        self.por_nome = {_chave(o.nome): o for o in db.scalars(select(modelo))}

    def __call__(self, nome: str, **extra):
        nome = " ".join(nome.split())
        obj = self.por_nome.get(_chave(nome))
        if obj is None:
            obj = self.modelo(nome=nome, **extra)
            self.db.add(obj)
            self.por_nome[_chave(nome)] = obj
            self.criados[self.modelo.__name__] += 1
        return obj


def _campo(d: dict) -> dict:
    """Converte um campo extra do Desk."""
    mascara = (d.get("Mascara") or "").strip()
    opcoes = [v.strip() for _, v in _pares(d.get("Lista")) if v.strip()]
    if opcoes:
        tipo = TipoCampo.LISTA
    elif mascara.startswith("[number]"):
        tipo = TipoCampo.NUMERO
    elif mascara.startswith("[calendar]"):
        tipo = TipoCampo.DATA
    else:
        tipo = TipoCampo.TEXTO
    return {
        "nome": " ".join(d["Nome"].split())[:150],
        "tipo": tipo,
        "opcoes": "\n".join(opcoes) or None,
        "multipla": d.get("LMultipla") == "on",
        "obrigatorio": d.get("Obrig") == "on",
        "ajuda": (d.get("LabelAjuda") or "").strip()[:300] or None,
        "mascara": mascara if mascara and not mascara.startswith("[") else None,
        "ativo": True,
    }


def _assuntos_unicos(detalhes: list[dict]) -> dict[int, str]:
    """No Desk o mesmo assunto pode se repetir (ex.: um para cada equipe). Aqui o nome é único:
    a repetição ganha um complemento entre parênteses (equipe, depois tipo, depois categoria)."""
    grupos = defaultdict(list)
    for d in detalhes:
        grupos[_chave(d["Assunto"])].append(d)
    nomes: dict[int, str] = {}
    for iguais in grupos.values():
        iguais.sort(key=lambda d: d["Chave"])
        primeiro = iguais[0]
        nomes[primeiro["Chave"]] = " ".join(primeiro["Assunto"].split())
        for d in iguais[1:]:
            for campo in ("CodGrupo", "CodProblemaTipo", "CodProblema"):
                extra = _nome(d.get(campo))
                if extra and extra != _nome(primeiro.get(campo)):
                    break
            else:
                extra = f"Desk {d['Chave']}"
            nomes[d["Chave"]] = f"{' '.join(d['Assunto'].split())} ({extra})"
    return nomes


def importar(db: Session, dados: dict) -> dict:
    criados: Counter = Counter()
    avisos: list[str] = []
    grupo = _Cadastro(db, Grupo, criados)
    catalogo = _Cadastro(db, Catalogo, criados)
    tipo = _Cadastro(db, Tipo, criados)
    ocorrencia = _Cadastro(db, TipoOcorrencia, criados)
    categoria = _Cadastro(db, Categoria, criados)
    subs = {(s.categoria_id, _chave(s.nome)): s for s in db.scalars(select(SubCategoria))}

    def sub_categoria(cat: Categoria, nome: str) -> SubCategoria:
        db.flush()
        s = subs.get((cat.id, _chave(nome)))
        if s is None:
            s = SubCategoria(categoria_id=cat.id, nome=" ".join(nome.split())[:100])
            db.add(s)
            subs[(cat.id, _chave(nome))] = s
            criados["SubCategoria"] += 1
        return s

    def classificar(problema: str | None, assunto: str) -> tuple[Categoria, SubCategoria | None]:
        """'TI - PAROU DE FUNCIONAR - B2B' -> categoria 'TI - PAROU DE FUNCIONAR', sub 'B2B'."""
        texto = problema or assunto
        conhecidas = sorted(categoria.por_nome.values(), key=lambda c: -len(c.nome))
        for c in conhecidas:
            k = _chave(c.nome)
            if _chave(texto) == k:
                return c, None
            if _chave(texto).startswith(k + " - "):
                resto = " ".join(texto.split())[len(c.nome) + 3 :].strip()
                return c, (sub_categoria(c, resto) if problema and resto else None)
        if not problema:
            return categoria(CATEGORIA_PADRAO), None
        cabeca, _, resto = texto.partition(" - ")
        c = categoria(cabeca)
        return c, (sub_categoria(c, resto) if resto.strip() else None)

    # ---- campos extras ----
    por_nome = defaultdict(list)
    for c in db.scalars(select(CampoExtra)):
        por_nome[_chave(c.nome)].append(c)
    nomes_desk = Counter(_chave(d["Nome"]) for d in dados["campos_detalhe"].values())
    campo_de: dict[int, CampoExtra] = {}
    for chave, d in sorted(dados["campos_detalhe"].items(), key=lambda kv: int(kv[0])):
        valores = _campo(d)
        existentes = por_nome.get(_chave(valores["nome"]), [])
        # só reaproveita pelo nome quando ele não se repete no Desk
        obj = existentes.pop(0) if existentes and nomes_desk[_chave(valores["nome"])] == 1 else None
        if obj is None:
            obj = CampoExtra()
            db.add(obj)
            criados["CampoExtra"] += 1
        else:
            criados["CampoExtra (atualizado)"] += 1
        for k, v in valores.items():
            setattr(obj, k, v)
        campo_de[int(chave)] = obj
        if d.get("Condicional") == "S" or d.get("TContainer") == "on":
            avisos.append(f"Campo “{valores['nome']}” é condicional no Desk: aqui ele aparece sempre.")

    # ---- auto-categorias ----
    detalhes = list(dados["detalhes"].values())
    nomes = _assuntos_unicos(detalhes)
    existentes_ac = {_chave(a.assunto): a for a in db.scalars(select(AutoCategoria))}
    vistos: set[int] = set()
    sem_campo: set[int] = set()
    for d in sorted(detalhes, key=lambda d: d["Chave"]):
        assunto = nomes[d["Chave"]][:300]
        cat, sub = classificar(_nome(d.get("CodProblema")), assunto)
        nome_ocorrencia = _nome(d.get("TipoOcorrencia"))
        if not nome_ocorrencia:
            avisos.append(f"“{assunto}”: sem tipo de ocorrência no Desk, ficou {OCORRENCIA_PADRAO}.")
        nome_tipo = _nome(d.get("CodProblemaTipo"))
        orientacao = "\n\n".join(t.strip() for t in (d.get("ObsImportante"), d.get("Descricao")) if t and t.strip())
        try:
            valor = Decimal(str(d.get("ValorPadrao")).replace(",", ".")) if d.get("ValorPadrao") else None
        except InvalidOperation:
            valor = None

        ac = existentes_ac.get(_chave(assunto))
        if ac is None:
            ac = AutoCategoria(assunto=assunto)
            db.add(ac)
            existentes_ac[_chave(assunto)] = ac
            criados["AutoCategoria"] += 1
        else:
            criados["AutoCategoria (atualizada)"] += 1
        ac.grupo = grupo(_nome(d.get("CodGrupo")) or "Sem classificação")
        ac.tipo_ocorrencia = ocorrencia(nome_ocorrencia or OCORRENCIA_PADRAO)
        ac.categoria = cat
        ac.sub_categoria = sub
        ac.tipo = tipo(nome_tipo[:100]) if nome_tipo else None
        ac.impacto = NIVEL.get(d.get("Impacto"), 2)
        ac.urgencia = NIVEL.get(d.get("Urgencia"), 2)
        ac.exige_aprovacao = d.get("Aprovacao") == "on"
        ac.exige_anexo = d.get("ObrigarAnexos") == "on"
        ac.valor_padrao_hora = valor
        ac.descricao = orientacao or None
        # no Desk, assunto fora do portal só é usado pelos operadores
        ac.ativo = d.get("Portal") == "on"
        ac.catalogos = list({id(c): c for c in (catalogo(n) for _, n in _pares(d.get("CCatalogo")))}.values())

        ce = dados["campos_por_assunto"].get(str(d["Chave"])) or {}
        ordem = ce.get("ordem") or {}
        permitidos = ce.get("permitidos") or []
        db.flush()
        ac.campos.clear()
        db.flush()
        ligados = []
        for i, k in enumerate(sorted(permitidos, key=lambda k: (int(ordem.get(str(k), 0)), permitidos.index(k)))):
            campo = campo_de.get(int(k))
            if campo is None:
                sem_campo.add(int(k))
                continue
            if campo.id in ligados:
                continue
            ligados.append(campo.id)
            ac.campos.append(AutoCategoriaCampoExtra(campo_extra_id=campo.id, ordem=i))
        vistos.add(ac.id)

    if sem_campo:
        avisos.append(f"{len(sem_campo)} campo(s) desativado(s) no Desk ficaram de fora: {sorted(sem_campo)}.")
    so_aqui = [a.assunto for a in existentes_ac.values() if a.id not in vistos]
    db.commit()
    return {"criados": dict(criados), "so_no_shoulderdesk": so_aqui, "avisos": avisos}


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    import app.main  # noqa: F401  (carrega tudo na ordem certa)
    from app.db import SessionLocal

    dados = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    with SessionLocal() as db:
        r = importar(db, dados)
    for k, v in r["criados"].items():
        print(f"{k}: {v}")
    if r["so_no_shoulderdesk"]:
        print("\nAssuntos que só existem no ShoulderDesk (não mexidos):")
        print("\n".join(f"  - {a}" for a in r["so_no_shoulderdesk"]))
    if r["avisos"]:
        print("\nAvisos:")
        print("\n".join(f"  - {a}" for a in r["avisos"]))


if __name__ == "__main__":
    main()
