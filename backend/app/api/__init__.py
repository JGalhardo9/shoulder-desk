"""Rotas da API. Tudo fica sob /api."""

from fastapi import APIRouter, Depends

from app.api import auditoria, auth, cadastros_catalogo, eventos, cadastros_especiais, cadastros_simples, catalogo, chamados, frases, ia, indicadores, notificacoes, setores, sla, tags, tarefas, tokens, usuarios, visoes, webhooks

api_router = APIRouter(prefix="/api")

from app.api.usuario_atual import cadastro_protegido  # noqa: E402

for r in [chamados.router, chamados.anexos_router, chamados.agenda_router, chamados.aprovacoes_router, *tags.routers, auditoria.router, auth.router, catalogo.router, eventos.router, frases.router, ia.router, indicadores.router, notificacoes.router, tarefas.router, tokens.router, usuarios.router, visoes.router, webhooks.router]:
    api_router.include_router(r)

# cadastros: ler = qualquer usuário identificado; criar/alterar = administrador
for r in [*cadastros_simples.routers, *cadastros_especiais.routers, *cadastros_catalogo.routers, *setores.routers, *sla.routers]:
    api_router.include_router(r, dependencies=[Depends(cadastro_protegido)])
