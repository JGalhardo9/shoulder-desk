"""Cadastros do catálogo de assuntos: campos extras e auto-categorias.

Auto-categoria = um assunto que o solicitante escolhe ao abrir o chamado
("TI - PAROU DE FUNCIONAR - CAIXAS ON-LINE"). Ela já define equipe, classificação,
impacto × urgência (→ prioridade), orientação, anexo obrigatório e os campos extras.
"""

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.api.comum import Texto, apagar, garantir_unico, obter_ou_404, salvar
from app.db import get_db
from app.models import (
    AutoCategoria,
    AutoCategoriaAprovador,
    AutoCategoriaCampoExtra,
    CampoExtra,
    Categoria,
    Grupo,
    Nivel,
    SubCategoria,
    Tipo,
    TipoCampo,
    TipoOcorrencia,
    Usuario,
)

INVALIDO = status.HTTP_422_UNPROCESSABLE_CONTENT


# =============================================================================
# Campos extras
# =============================================================================

campos_extras = APIRouter(prefix="/campos-extras", tags=["Campos extras"])


class CampoExtraOut(BaseModel):
    id: int
    nome: str
    tipo: TipoCampo
    opcoes: list[str]
    multipla: bool
    obrigatorio: bool
    ajuda: str | None
    mascara: str | None
    ativo: bool
    total_assuntos: int  # em quantas auto-categorias está


class CampoExtraSalvar(BaseModel):
    nome: Texto(150) | None = None
    tipo: TipoCampo | None = None
    opcoes: list[str] | None = None
    multipla: bool | None = None
    obrigatorio: bool | None = None
    ajuda: Texto(300) | None = None
    mascara: Texto(50) | None = None
    ativo: bool | None = None

    @field_validator("opcoes")
    @classmethod
    def _limpar(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return v
        vistas, saida = set(), []
        for o in (x.strip() for x in v):
            if o and o.lower() not in vistas:
                vistas.add(o.lower())
                saida.append(o)
        return saida


class CampoExtraCriar(CampoExtraSalvar):
    nome: Texto(150)
    tipo: TipoCampo = TipoCampo.TEXTO


def _campo_out(db: Session, c: CampoExtra) -> CampoExtraOut:
    total = len(db.scalars(select(AutoCategoriaCampoExtra.auto_categoria_id)
                           .where(AutoCategoriaCampoExtra.campo_extra_id == c.id)).all())
    return CampoExtraOut(id=c.id, nome=c.nome, tipo=c.tipo, opcoes=c.lista_opcoes, multipla=c.multipla,
                         obrigatorio=c.obrigatorio, ajuda=c.ajuda, mascara=c.mascara, ativo=c.ativo,
                         total_assuntos=total)


def _aplicar_campo(c: CampoExtra, dados: CampoExtraSalvar) -> None:
    for campo, valor in dados.model_dump(exclude_unset=True).items():
        if campo == "opcoes":
            c.opcoes = "\n".join(valor) if valor else None
        elif valor is not None or campo in ("ajuda", "mascara"):
            setattr(c, campo, valor)
    if c.tipo == TipoCampo.LISTA and not c.lista_opcoes:
        raise HTTPException(INVALIDO, "Campo do tipo lista precisa de pelo menos uma opção.")
    if c.tipo != TipoCampo.LISTA:
        c.opcoes, c.multipla = None, False
    if c.tipo != TipoCampo.TEXTO:
        c.mascara = None


@campos_extras.get("", response_model=list[CampoExtraOut], summary="Listar campos extras")
def listar_campos(ativo: bool | None = None, busca: str | None = None, db: Session = Depends(get_db)):
    consulta = select(CampoExtra).order_by(CampoExtra.nome)
    if ativo is not None:
        consulta = consulta.where(CampoExtra.ativo == ativo)
    if busca and busca.strip():
        consulta = consulta.where(CampoExtra.nome.ilike(f"%{busca.strip()}%"))
    return [_campo_out(db, c) for c in db.scalars(consulta)]


@campos_extras.get("/{id_}", response_model=CampoExtraOut, summary="Detalhe")
def detalhe_campo(id_: int, db: Session = Depends(get_db)):
    return _campo_out(db, obter_ou_404(db, CampoExtra, id_, "Campo extra"))


@campos_extras.post("", response_model=CampoExtraOut, status_code=status.HTTP_201_CREATED, summary="Criar")
def criar_campo(dados: CampoExtraCriar, db: Session = Depends(get_db)):
    c = CampoExtra(nome=dados.nome, tipo=dados.tipo)
    _aplicar_campo(c, dados)
    db.add(c)
    salvar(db, c)
    return _campo_out(db, c)


@campos_extras.patch("/{id_}", response_model=CampoExtraOut, summary="Alterar / ativar / desativar")
def alterar_campo(id_: int, dados: CampoExtraSalvar, db: Session = Depends(get_db)):
    c = obter_ou_404(db, CampoExtra, id_, "Campo extra")
    _aplicar_campo(c, dados)
    salvar(db, c)
    return _campo_out(db, c)


@campos_extras.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar (se não houver respostas)")
def apagar_campo(id_: int, db: Session = Depends(get_db)):
    """Sai dos assuntos que o usam; recusado se algum chamado já tiver resposta nele."""
    c = obter_ou_404(db, CampoExtra, id_, "Campo extra")
    apagar(db, c, c.nome, ligacoes=("AutoCategoriaCampoExtra",))


# =============================================================================
# Auto-categorias
# =============================================================================

auto_categorias = APIRouter(prefix="/auto-categorias", tags=["Auto-categorias"])


class RefNome(BaseModel):
    id: int
    nome: str


class AutoCategoriaOut(BaseModel):
    id: int
    assunto: str
    grupo: RefNome
    tipo_ocorrencia: RefNome
    categoria: RefNome
    sub_categoria: RefNome | None
    tipo: RefNome | None
    impacto: int
    urgencia: int
    exige_aprovacao: bool
    permite_fcr: bool
    exige_anexo: bool
    valor_padrao_hora: Decimal | None
    descricao: str | None
    campos_extras_ids: list[int]  # na ordem em que aparecem ao abrir o chamado
    aprovadores: list[RefNome] = []  # na ordem; pedidos ao abrir se exige_aprovacao
    aprovacao_sequencial: bool = False
    ativo: bool


class AutoCategoriaSalvar(BaseModel):
    assunto: Texto(300) | None = None
    grupo_id: int | None = None
    tipo_ocorrencia_id: int | None = None
    categoria_id: int | None = None
    sub_categoria_id: int | None = None
    tipo_id: int | None = None
    impacto: Nivel | None = None
    urgencia: Nivel | None = None
    exige_aprovacao: bool | None = None
    permite_fcr: bool | None = None
    exige_anexo: bool | None = None
    valor_padrao_hora: Decimal | None = Field(None, ge=0, max_digits=10, decimal_places=2)
    descricao: str | None = None
    campos_extras_ids: list[int] | None = None
    aprovadores_ids: list[int] | None = Field(None, max_length=10)
    aprovacao_sequencial: bool | None = None
    ativo: bool | None = None


class AutoCategoriaCriar(AutoCategoriaSalvar):
    assunto: Texto(300)
    grupo_id: int
    tipo_ocorrencia_id: int
    categoria_id: int
    impacto: Nivel = Nivel.BAIXA
    urgencia: Nivel = Nivel.BAIXA


def _ref(obj) -> RefNome | None:
    return RefNome(id=obj.id, nome=obj.nome) if obj is not None else None


def _ac_out(a: AutoCategoria) -> AutoCategoriaOut:
    return AutoCategoriaOut(
        id=a.id, assunto=a.assunto, grupo=_ref(a.grupo), tipo_ocorrencia=_ref(a.tipo_ocorrencia),
        categoria=_ref(a.categoria), sub_categoria=_ref(a.sub_categoria), tipo=_ref(a.tipo),
        impacto=a.impacto, urgencia=a.urgencia, exige_aprovacao=a.exige_aprovacao, permite_fcr=a.permite_fcr,
        exige_anexo=a.exige_anexo, valor_padrao_hora=a.valor_padrao_hora, descricao=a.descricao,
        campos_extras_ids=[v.campo_extra_id for v in a.campos],
        aprovadores=[RefNome(id=v.usuario.id, nome=v.usuario.nome) for v in a.aprovadores],
        aprovacao_sequencial=len({v.ordem for v in a.aprovadores}) > 1, ativo=a.ativo,
    )


# campo -> (modelo, nome para a mensagem)
REFERENCIAS = {
    "grupo_id": (Grupo, "Equipe"),
    "tipo_ocorrencia_id": (TipoOcorrencia, "Tipo de ocorrência"),
    "categoria_id": (Categoria, "Categoria"),
    "sub_categoria_id": (SubCategoria, "Sub-categoria"),
    "tipo_id": (Tipo, "Tipo"),
}


def _aplicar_ac(db: Session, a: AutoCategoria, dados: AutoCategoriaSalvar) -> None:
    alteracoes = dados.model_dump(exclude_unset=True)
    for campo, valor in alteracoes.items():
        if campo in REFERENCIAS and valor is not None:
            modelo, nome = REFERENCIAS[campo]
            if db.get(modelo, valor) is None:
                raise HTTPException(INVALIDO, f"{nome} {valor} não encontrado(a).")
        if campo in ("campos_extras_ids", "aprovadores_ids", "aprovacao_sequencial"):
            continue
        if campo == "descricao":
            valor = (valor or "").strip() or None
        if valor is not None or campo in ("sub_categoria_id", "tipo_id", "valor_padrao_hora", "descricao"):
            setattr(a, campo, valor)
    # sub-categoria tem de ser da categoria escolhida (ao trocar a categoria, a antiga sai)
    if a.sub_categoria_id is not None:
        sub = db.get(SubCategoria, a.sub_categoria_id)
        if sub.categoria_id != a.categoria_id:
            if "sub_categoria_id" in alteracoes:
                raise HTTPException(INVALIDO, "A sub-categoria não pertence à categoria escolhida.")
            a.sub_categoria_id = None
    if dados.campos_extras_ids is not None:
        ids = list(dict.fromkeys(dados.campos_extras_ids))
        existentes = set(db.scalars(select(CampoExtra.id).where(CampoExtra.id.in_(ids))))
        if faltando := [i for i in ids if i not in existentes]:
            raise HTTPException(INVALIDO, f"Campo(s) extra(s) não encontrado(s): {faltando}.")
        # reaproveita os vínculos que já existem (mesma chave) e só muda a ordem
        atuais = {v.campo_extra_id: v for v in a.campos}
        novos = []
        for n, i in enumerate(ids, start=1):
            vinculo = atuais.get(i) or AutoCategoriaCampoExtra(campo_extra_id=i)
            vinculo.ordem = n
            novos.append(vinculo)
        a.campos = novos


def _aplicar_aprovadores(db: Session, a: AutoCategoria, dados: AutoCategoriaSalvar) -> None:
    """Quem aprova o assunto. Em sequência = ordem 1, 2, 3...; todos juntos = mesma ordem."""
    if dados.aprovadores_ids is None and dados.aprovacao_sequencial is None:
        return
    ids = list(dict.fromkeys(dados.aprovadores_ids if dados.aprovadores_ids is not None
                             else [v.usuario_id for v in a.aprovadores]))
    sequencial = (dados.aprovacao_sequencial if dados.aprovacao_sequencial is not None
                  else len({v.ordem for v in a.aprovadores}) > 1)
    usuarios = {u.id: u for u in db.scalars(select(Usuario).where(Usuario.id.in_(ids)))}
    if faltando := [i for i in ids if i not in usuarios]:
        raise HTTPException(INVALIDO, f"Aprovador(es) não encontrado(s): {faltando}.")
    atuais = {v.usuario_id: v for v in a.aprovadores}
    novos = []
    for n, i in enumerate(ids, start=1):
        vinculo = atuais.get(i) or AutoCategoriaAprovador(usuario=usuarios[i])
        vinculo.ordem = n if sequencial else 1
        novos.append(vinculo)
    a.aprovadores = novos


def _carregar(db: Session, id_: int) -> AutoCategoria:
    return obter_ou_404(db, AutoCategoria, id_, "Auto-categoria")


@auto_categorias.get("", response_model=list[AutoCategoriaOut], summary="Listar auto-categorias")
def listar_ac(ativo: bool | None = None, busca: str | None = None, grupo_id: int | None = None,
              categoria_id: int | None = None, db: Session = Depends(get_db)):
    consulta = select(AutoCategoria).order_by(AutoCategoria.assunto).options(
        selectinload(AutoCategoria.grupo), selectinload(AutoCategoria.tipo_ocorrencia),
        selectinload(AutoCategoria.categoria), selectinload(AutoCategoria.sub_categoria),
        selectinload(AutoCategoria.tipo), selectinload(AutoCategoria.campos))
    if ativo is not None:
        consulta = consulta.where(AutoCategoria.ativo == ativo)
    if grupo_id is not None:
        consulta = consulta.where(AutoCategoria.grupo_id == grupo_id)
    if categoria_id is not None:
        consulta = consulta.where(AutoCategoria.categoria_id == categoria_id)
    if busca and busca.strip():
        termo = f"%{busca.strip()}%"
        consulta = consulta.where(or_(AutoCategoria.assunto.ilike(termo), AutoCategoria.descricao.ilike(termo)))
    return [_ac_out(a) for a in db.scalars(consulta)]


@auto_categorias.get("/{id_}", response_model=AutoCategoriaOut, summary="Detalhe")
def detalhe_ac(id_: int, db: Session = Depends(get_db)):
    return _ac_out(_carregar(db, id_))


@auto_categorias.post("", response_model=AutoCategoriaOut, status_code=status.HTTP_201_CREATED, summary="Criar")
def criar_ac(dados: AutoCategoriaCriar, db: Session = Depends(get_db)):
    garantir_unico(db, AutoCategoria, AutoCategoria.assunto, dados.assunto)
    a = AutoCategoria()
    _aplicar_ac(db, a, dados)
    _aplicar_aprovadores(db, a, dados)
    db.add(a)
    salvar(db, a)
    return _ac_out(a)


@auto_categorias.patch("/{id_}", response_model=AutoCategoriaOut, summary="Alterar / ativar / desativar")
def alterar_ac(id_: int, dados: AutoCategoriaSalvar, db: Session = Depends(get_db)):
    a = _carregar(db, id_)
    if dados.assunto:
        garantir_unico(db, AutoCategoria, AutoCategoria.assunto, dados.assunto, ignorar_id=id_)
    _aplicar_ac(db, a, dados)
    _aplicar_aprovadores(db, a, dados)
    salvar(db, a)
    return _ac_out(a)


@auto_categorias.delete("/{id_}", status_code=status.HTTP_204_NO_CONTENT, summary="Apagar (se nenhum chamado usar)")
def apagar_ac(id_: int, db: Session = Depends(get_db)):
    """Leva junto os campos, catálogos e aprovadores do assunto; frases ligadas a ele passam a valer para todos."""
    a = obter_ou_404(db, AutoCategoria, id_, "Auto-categoria")
    apagar(db, a, a.assunto, ligacoes=("AutoCategoriaCampoExtra", "AutoCategoriaCatalogo", "AutoCategoriaAprovador"),
           anular=("FrasePronta.AutoCategoriaId",))


routers = [campos_extras, auto_categorias]
