"""Identificação do usuário.

- AUTH_MODO=okta (produção): token do Okta em ``Authorization: Bearer``. Na primeira
  entrada a pessoa é cadastrada como solicitante; quem está bloqueado em Acessos não entra.
- Token de API pessoal (``Authorization: Bearer sdk_...``): vale nos dois modos, com os
  escopos dele (ver app/services/tokens_api.py).
- AUTH_MODO=dev (padrão, desenvolvimento): cabeçalho ``X-Usuario-Id``.
  Nunca usar em produção: qualquer um pode se passar por outro usuário.
"""

import re
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth_okta import Identidade, TokenInvalido, identidade_do_token
from app import auditoria
from app.config import get_settings
from app.db import get_db
from app.models import Perfil, Unidade, Usuario
from app.services import tokens_api


def usuario_atual(
    request: Request,
    x_usuario_id: Annotated[int | None, Header(description="Só no modo dev: id do usuário (1 admin, 2 operador, 3 loja)")] = None,
    authorization: Annotated[str | None, Header(description="Modo okta: Bearer <token de acesso do Okta>")] = None,
    db: Session = Depends(get_db),
) -> Usuario:
    usuario = _identificar(request, x_usuario_id, authorization, db)
    tipo, _, token = (authorization or "").partition(" ")
    auditoria.definir_autor(db, usuario.id, via_token=tipo.lower() == "bearer" and token.startswith(tokens_api.PREFIXO))
    return usuario


def _identificar(request: Request, x_usuario_id: int | None, authorization: str | None, db: Session) -> Usuario:
    tipo, _, token = (authorization or "").partition(" ")
    if tipo.lower() == "bearer" and token.startswith(tokens_api.PREFIXO):
        # token de API pessoal (vale em qualquer modo de login)
        return tokens_api.usuario_do_token(db, token, request.method, request.url.path)
    if get_settings().usa_okta:
        return _pelo_okta(authorization, db)
    if x_usuario_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Informe o usuário no cabeçalho X-Usuario-Id.")
    usuario = db.get(Usuario, x_usuario_id)
    if usuario is None or not usuario.ativo:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuário inexistente ou inativo.")
    return usuario


def _pelo_okta(authorization: str | None, db: Session) -> Usuario:
    """Okta diz QUEM é (e-mail). Na 1ª entrada a pessoa vira solicitante; a tela Acessos
    ajusta perfil, unidade e equipes, e pode bloquear."""
    tipo, _, token = (authorization or "").partition(" ")
    if tipo.lower() != "bearer" or not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Faça login.", headers={"WWW-Authenticate": "Bearer"})
    try:
        quem = identidade_do_token(token)
    except TokenInvalido:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão inválida ou expirada. Faça login de novo.",
                            headers={"WWW-Authenticate": "Bearer"}) from None
    usuario = _por_email(db, quem.email) or _cadastrar_na_primeira_entrada(db, quem)
    _atualizar_unidade(db, usuario, quem.unidade)
    if not usuario.ativo:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Seu acesso ao ShoulderDesk está bloqueado. Fale com um administrador.")
    return usuario


def _atualizar_unidade(db: Session, usuario: Usuario, valor: str | None) -> None:
    """A unidade vem do login (Okta): código ("001", "1") ou nome da loja/escritório.
    Sem a informação no token, ou sem unidade cadastrada que bata, fica como está."""
    if not valor:
        return
    unidade = db.scalar(select(Unidade).where(func.lower(Unidade.codigo) == valor.lower()))
    if unidade is None and valor.isdigit():
        # "1" no Okta x "001" no cadastro
        unidade = next((u for u in db.scalars(select(Unidade)) if u.codigo.isdigit() and int(u.codigo) == int(valor)), None)
    if unidade is None:
        unidade = db.scalar(select(Unidade).where(func.lower(Unidade.nome) == valor.lower()))
    if unidade is not None and usuario.unidade_id != unidade.id:
        usuario.unidade_id = unidade.id
        db.commit()


def _por_email(db: Session, email: str) -> Usuario | None:
    return db.scalar(select(Usuario).where(func.lower(Usuario.email) == email))


def nome_pelo_email(email: str) -> str:
    """juliano.galhardo@empresa.com -> Juliano Galhardo (o admin pode corrigir em Acessos)."""
    partes = [p for p in re.split(r"[._\-]+", email.split("@")[0]) if p]
    return " ".join(p.capitalize() for p in partes) or email


def _cadastrar_na_primeira_entrada(db: Session, quem: Identidade) -> Usuario:
    cfg = get_settings()
    dominio = quem.email.rsplit("@", 1)[-1]
    permitido = cfg.okta_cadastro_automatico and (
        not cfg.okta_dominios or dominio in {d.lower().lstrip("@") for d in cfg.okta_dominios})
    if not permitido:
        raise HTTPException(status.HTTP_403_FORBIDDEN,
                            f"O e-mail {quem.email} ainda não tem acesso ao ShoulderDesk. Peça a um administrador.")
    usuario = Usuario(nome=(quem.nome or nome_pelo_email(quem.email))[:150], email=quem.email,
                      perfil=Perfil.SOLICITANTE)
    db.add(usuario)
    try:
        db.commit()
    except IntegrityError:
        # duas requisições da mesma pessoa ao mesmo tempo: a outra já cadastrou
        db.rollback()
        return _por_email(db, quem.email)
    return usuario


def eh_operador(usuario: Usuario) -> bool:
    return usuario.perfil in (Perfil.OPERADOR, Perfil.ADMINISTRADOR)


def operador_atual(usuario: Usuario = Depends(usuario_atual)) -> Usuario:
    if not eh_operador(usuario):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Ação permitida apenas para operadores.")
    return usuario


def admin_atual(usuario: Usuario = Depends(usuario_atual)) -> Usuario:
    if usuario.perfil != Perfil.ADMINISTRADOR:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Ação permitida apenas para administradores.")
    return usuario


def cadastro_protegido(request: Request, usuario: Usuario = Depends(usuario_atual)) -> Usuario:
    """Cadastros: qualquer usuário identificado lê; só administrador cria ou altera."""
    if request.method not in ("GET", "HEAD", "OPTIONS") and usuario.perfil != Perfil.ADMINISTRADOR:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Só administradores podem alterar cadastros.")
    return usuario


UsuarioAtual = Annotated[Usuario, Depends(usuario_atual)]
OperadorAtual = Annotated[Usuario, Depends(operador_atual)]
AdminAtual = Annotated[Usuario, Depends(admin_atual)]
