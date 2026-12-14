"""Identificação do usuário — PROVISÓRIA até o login com Google Workspace (parte 11).

Por enquanto cada requisição informa quem é no cabeçalho ``X-Usuario-Id``.
Não usar em produção: qualquer um pode se passar por outro usuário.
"""

from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Perfil, Usuario


def usuario_atual(
    x_usuario_id: Annotated[int | None, Header(description="PROVISÓRIO: id do usuário (1 admin, 2 operador, 3 loja)")] = None,
    db: Session = Depends(get_db),
) -> Usuario:
    if x_usuario_id is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Informe o usuário no cabeçalho X-Usuario-Id.")
    usuario = db.get(Usuario, x_usuario_id)
    if usuario is None or not usuario.ativo:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuário inexistente ou inativo.")
    return usuario


def eh_operador(usuario: Usuario) -> bool:
    return usuario.perfil in (Perfil.OPERADOR, Perfil.ADMINISTRADOR)


def operador_atual(usuario: Usuario = Depends(usuario_atual)) -> Usuario:
    if not eh_operador(usuario):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Ação permitida apenas para operadores.")
    return usuario


UsuarioAtual = Annotated[Usuario, Depends(usuario_atual)]
OperadorAtual = Annotated[Usuario, Depends(operador_atual)]
