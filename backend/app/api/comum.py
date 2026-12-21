"""Funções comuns às rotas."""

from typing import Annotated

from fastapi import HTTPException, status
from pydantic import StringConstraints
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.base import Base


def Texto(maximo: int | None = None, minimo: int = 1):
    """Tipo de texto obrigatório: tira espaços das pontas e valida o tamanho."""
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=minimo, max_length=maximo)]


def obter_ou_404(db: Session, modelo, id_: int, nome: str | None = None):
    obj = db.get(modelo, id_)
    if obj is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{nome or modelo.__name__} {id_} não encontrado(a).")
    return obj


def garantir_unico(db: Session, modelo, coluna, valor: str, ignorar_id: int | None = None, *filtros) -> None:
    """Recusa (409) se já existir registro com o mesmo valor, sem diferenciar maiúsculas."""
    consulta = select(modelo.id).where(func.lower(coluna) == valor.lower(), *filtros)
    if ignorar_id is not None:
        consulta = consulta.where(modelo.id != ignorar_id)
    if db.scalar(consulta.limit(1)) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Já existe um registro com '{valor}'.")


def salvar(db: Session, obj=None):
    """Commit; se o banco recusar por duplicidade/chave, devolve 409 em vez de erro 500."""
    try:
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "O banco recusou a gravação (registro duplicado ou referência inválida).") from erro
    if obj is not None:
        db.refresh(obj)
    return obj


# Onde um cadastro pode estar em uso, em palavras (singular, plural)
_ONDE = {
    "Chamado": ("chamado", "chamados"),
    "Interacao": ("resposta de chamado", "respostas de chamados"),
    "AutoCategoria": ("auto-categoria", "auto-categorias"),
    "SubCategoria": ("sub-categoria", "sub-categorias"),
    "ChamadoCampoExtra": ("resposta de campo extra", "respostas de campos extras"),
    "Usuario": ("usuário", "usuários"),
    "FrasePronta": ("frase pronta", "frases prontas"),
}


def apagar(db: Session, obj, nome: str, *, ligacoes: tuple[str, ...] = (), anular: tuple[str, ...] = ()) -> None:
    """Apaga um cadastro de vez.

    - ``ligacoes``: tabelas só de ligação (ex.: GrupoOperador) cujas linhas saem junto.
    - ``anular``: "Tabela.Coluna" que ficam vazias em vez de impedir (ex.: FrasePronta.AutoCategoriaId).
    - Qualquer outro uso (chamados, auto-categorias...) impede, com 409 explicando onde está em uso:
      o histórico dos chamados não pode perder a referência. Nesse caso, o caminho é desativar.
    """
    tabela = obj.__table__
    usos: dict[str, int] = {}
    alvos = []
    for t in tabela.metadata.sorted_tables:
        for fk in t.foreign_keys:
            if fk.column.table is not tabela:
                continue
            alvos.append((t, fk.parent))
            if t.name in ligacoes or f"{t.name}.{fk.parent.name}" in anular:
                continue
            n = db.scalar(select(func.count()).select_from(t).where(fk.parent == obj.id)) or 0
            if n:
                usos[t.name] = usos.get(t.name, 0) + n
    if usos:
        partes = []
        for t, n in usos.items():
            um, varios = _ONDE.get(t, (t, t))
            partes.append(f"{n} {um if n == 1 else varios}")
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Não dá para apagar “{nome}”: está em uso em {', '.join(partes)}. "
            "Desative para tirar das listas sem perder o histórico.",
        )
    for t, coluna in alvos:
        if t.name == "GrupoOperador":
            # pelo ORM (não delete em lote): cada usuário que perde a equipe entra na auditoria de acessos
            for operador in list(obj.operadores):
                operador.grupos.remove(obj)
            db.flush()
        elif t.name in ligacoes:
            db.execute(delete(t).where(coluna == obj.id))
        elif f"{t.name}.{coluna.name}" in anular:
            _anular_pelo_orm(db, t, coluna, obj.id)
    db.expire_all()  # as coleções carregadas não têm mais as linhas de ligação
    db.delete(obj)
    try:
        db.commit()
    except IntegrityError as erro:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, f"Não dá para apagar “{nome}”: está em uso.") from erro


def _anular_pelo_orm(db: Session, tabela, coluna, id_: int) -> None:
    """Esvazia a coluna linha a linha pelo ORM (não update em lote), para a auditoria registrar."""
    modelo = next(m.class_ for m in Base.registry.mappers if m.local_table is tabela)
    atributo = modelo.__mapper__.get_property_by_column(coluna).key
    for linha in db.scalars(select(modelo).where(getattr(modelo, atributo) == id_)).all():
        setattr(linha, atributo, None)
