"""Tokens de API pessoais.

- O token (``sdk_...``) aparece uma vez, ao criar; o banco guarda só o SHA-256.
- Só administrador cria e usa: o token só vale enquanto o dono for admin (perfil conferido a cada uso).
- Age como o dono (mesmas regras) e só entra nas áreas dos escopos dele.
- Nunca dá mais que o criador: cada escopo exige um perfil mínimo, conferido ao criar.
- Escopos são ``<área>:ler`` e ``<área>:escrever`` (escrever inclui ler).
- Fora de alcance de qualquer token: usuários, tokens, webhooks, tarefas agendadas, login e
  tempo real. Isso impede um token vazado de criar outros tokens ou mexer em acessos.
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ApiToken, Perfil, Usuario
from app.models.base import agora_utc
from app.permissoes import pode_administrar

PREFIXO = "sdk_"
_PESO = {Perfil.SOLICITANTE: 0, Perfil.OPERADOR: 1, Perfil.ADMINISTRADOR: 2}

# escopo -> perfil mínimo de quem pode criá-lo
ESCOPOS: dict[str, Perfil] = {
    "chamados:ler": Perfil.SOLICITANTE,
    "chamados:escrever": Perfil.SOLICITANTE,
    "notificacoes:ler": Perfil.SOLICITANTE,
    "notificacoes:escrever": Perfil.SOLICITANTE,
    "cadastros:ler": Perfil.SOLICITANTE,
    "cadastros:escrever": Perfil.ADMINISTRADOR,
    "indicadores:ler": Perfil.OPERADOR,
}

# primeiro trecho do caminho (depois de /api) -> área
AREAS = {
    "chamados": "chamados", "anexos": "chamados", "agenda": "chamados", "aprovacoes": "chamados",
    "frases-prontas": "chamados", "catalogo": "chamados",
    "notificacoes": "notificacoes",
    "indicadores": "indicadores",
    "categorias": "cadastros", "tipos": "cadastros", "canais": "cadastros", "tipos-ocorrencia": "cadastros",
    "formas-atendimento": "cadastros", "causas": "cadastros", "terceiros": "cadastros", "catalogos": "cadastros",
    "sub-categorias": "cadastros", "status": "cadastros", "unidades": "cadastros", "prioridades": "cadastros",
    "campos-extras": "cadastros", "auto-categorias": "cadastros", "setores": "cadastros", "grupos": "cadastros",
    "sla": "cadastros", "tags": "cadastros", "expediente": "cadastros", "feriados": "cadastros",
}


def peso(perfil: Perfil) -> int:
    return _PESO[perfil]


def validar_escopos(escopos: list[str], criador: Usuario) -> list[str]:
    """Escopos conhecidos, sem repetir, e que o criador tem direito de dar."""
    unicos = list(dict.fromkeys(escopos))
    if not unicos:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Escolha ao menos um escopo.")
    for e in unicos:
        if e not in ESCOPOS:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Escopo desconhecido: {e}.")
        if peso(criador.perfil) < peso(ESCOPOS[e]):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Seu perfil não permite o escopo {e}.")
    return unicos


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def criar(db: Session, usuario: Usuario, nome: str, escopos: list[str], dias_validade: int | None) -> tuple[ApiToken, str]:
    escopos = validar_escopos(escopos, usuario)
    token = PREFIXO + secrets.token_urlsafe(32)
    registro = ApiToken(
        usuario_id=usuario.id, nome=nome, prefixo=token[:8], token_hash=_hash(token), escopos=",".join(escopos),
        expira_em=agora_utc() + timedelta(days=dias_validade) if dias_validade else None)
    db.add(registro)
    db.commit()
    return registro, token


def escopo_exigido(metodo: str, caminho: str) -> str | None:
    """Escopo que a rota pede, ou None se nenhum token pode chamá-la."""
    partes = [p for p in caminho.split("/") if p]
    if len(partes) < 2 or partes[0] != "api":
        return None
    area = AREAS.get(partes[1])
    if area is None or "sugestao-ia" in partes:  # a IA custa dinheiro: só quem está logado a aciona, não um token
        return None
    return f"{area}:{'ler' if metodo in ('GET', 'HEAD', 'OPTIONS') else 'escrever'}"


def _permite(escopos: set[str], exigido: str) -> bool:
    area, _, acao = exigido.partition(":")
    return exigido in escopos or (acao == "ler" and f"{area}:escrever" in escopos)


def _recusar(codigo: int, msg: str):
    return HTTPException(codigo, msg, headers={"WWW-Authenticate": "Bearer"} if codigo == 401 else None)


def usuario_do_token(db: Session, token: str, metodo: str, caminho: str, agora: datetime | None = None) -> Usuario:
    agora = agora or agora_utc()
    t = db.scalar(select(ApiToken).where(ApiToken.token_hash == _hash(token)))
    if t is None or t.revogado_em is not None or (t.expira_em is not None and t.expira_em <= agora):
        raise _recusar(status.HTTP_401_UNAUTHORIZED, "Token de API inválido, expirado ou revogado.")
    usuario = db.get(Usuario, t.usuario_id)
    if usuario is None or not usuario.ativo or not pode_administrar(usuario):
        raise _recusar(status.HTTP_401_UNAUTHORIZED, "Token de API inválido, expirado ou revogado.")
    exigido = escopo_exigido(metodo, caminho)
    if exigido is None:
        raise _recusar(status.HTTP_403_FORBIDDEN, "Esta rota não aceita token de API.")
    if not _permite(set(t.escopos.split(",")), exigido):
        raise _recusar(status.HTTP_403_FORBIDDEN, f"O token não tem o escopo {exigido}.")
    if t.ultimo_uso_em is None or agora - t.ultimo_uso_em >= timedelta(minutes=1):  # sem gravar a cada chamada
        t.ultimo_uso_em = agora
        db.commit()
    return usuario
