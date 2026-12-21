"""Regras de permissão do ShoulderDesk num lugar só (funções puras, sem acesso ao banco).

Perfis fixos:
- solicitante: vê e escreve só nos próprios chamados (e naqueles em que foi chamado para aprovar);
  não vê o que é interno (interações privadas, etiquetas); não mexe em chamado encerrado.
- operador: vê e atua em todos os chamados, esteja ou não na equipe dele (a equipe só restringe os
  indicadores); o conteúdo interno é visível.
- administrador: tudo do operador, mais cadastros, acessos, webhooks, tokens, tarefas e auditoria.

As dependências do FastAPI derivadas daqui (``admin_atual``, ``operador_atual``, ``cadastro_protegido``)
ficam em ``app/api/usuario_atual.py``, junto da identificação do usuário: importá-las aqui seria circular.
"""

from __future__ import annotations

from sqlalchemy import ColumnElement

from app.models import Chamado, Interacao, Perfil, SituacaoStatus, Usuario

_ENCERRADOS = (SituacaoStatus.FINALIZADO, SituacaoStatus.CANCELADO)


def eh_operador(usuario: Usuario) -> bool:
    """Operador ou administrador (o administrador também atende chamados)."""
    return usuario.perfil in (Perfil.OPERADOR, Perfil.ADMINISTRADOR)


def pode_administrar(usuario: Usuario) -> bool:
    return usuario.perfil == Perfil.ADMINISTRADOR


def pode_ver_visao_geral(usuario: Usuario) -> bool:
    """Indicadores de todas as equipes somadas (coordenação)."""
    return pode_administrar(usuario)


def eh_aprovador(chamado: Chamado, usuario: Usuario) -> bool:
    """Foi chamado para aprovar (agora ou em pedido antigo)."""
    return any(a.aprovador_id == usuario.id for a in chamado.aprovacoes)


def pode_ver_chamado(chamado: Chamado, usuario: Usuario) -> bool:
    """Abrir o chamado: operador, o próprio solicitante ou quem foi chamado para aprovar."""
    return eh_operador(usuario) or chamado.solicitante_id == usuario.id or eh_aprovador(chamado, usuario)


def pode_editar_chamado(chamado: Chamado, usuario: Usuario) -> bool:
    """Escrever no chamado (mensagem, anexo): quem vê; o solicitante não mexe em chamado encerrado."""
    if not pode_ver_chamado(chamado, usuario):
        return False
    return eh_operador(usuario) or chamado.status.situacao not in _ENCERRADOS


def pode_ver_conteudo_interno(usuario: Usuario) -> bool:
    """Interações privadas, etiquetas, comentários internos."""
    return eh_operador(usuario)


def pode_ver_interacao(interacao: Interacao, usuario: Usuario) -> bool:
    return interacao.publica or pode_ver_conteudo_interno(usuario)


def filtro_chamados_visiveis(usuario: Usuario) -> list[ColumnElement[bool]]:
    """Condições da listagem/contadores: operador vê tudo; solicitante, só os que abriu.

    Atenção: o detalhe (``pode_ver_chamado``) também libera quem foi chamado para aprovar; a lista não.
    Mantido como estava (ver relatório da refatoração)."""
    return [] if eh_operador(usuario) else [Chamado.solicitante_id == usuario.id]
