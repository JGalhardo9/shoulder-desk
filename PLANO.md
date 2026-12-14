# Plano de construção — ShoulderDesk

Stack: **Python 3.13 + FastAPI + SQLAlchemy 2 + SQL Server** (driver pymssql) no backend,
**React + TypeScript (Vite)** no frontend. Dependências Python gerenciadas pelo **uv**.
Referência funcional: [MAPEAMENTO_DESK.md](MAPEAMENTO_DESK.md).

Cada parte é entregue e revisada antes de começar a próxima.

| # | Parte | Entrega | Status |
|---|---|---|---|
| 1 | Estrutura do projeto | Repositório, projeto Python (uv), API mínima com `/health` e `/health/db`, modo sem banco (SQLite), testes | ✅ feito (refeito em Python) |
| 2 | Banco de dados | Script SQL do schema (cadastros, chamado, interação, anexo, log) + carga inicial com os valores atuais do Desk | ✅ scripts prontos (falta executar num SQL Server) |
| 3 | Modelos | Modelos SQLAlchemy das 29 tabelas, carga inicial do modo sem banco, gerador do código do chamado, teste que compara os modelos com o script SQL | ✅ feito |
| 4 | API de cadastros | Listar/criar/alterar/desativar: categorias, sub-categorias, tipos, canais, tipos de ocorrência, formas de atendimento, status, causas, grupos, terceiros, catálogos, frases prontas, unidades; consulta de prioridades e matriz | ✅ feito |
| 5 | API de chamados | Abrir, listar com filtros/abas, contadores, detalhe, interação (status/transferência/causa), assumir, reclassificar, comentário interno, anexos, log. Usuário provisório via cabeçalho `X-Usuario-Id` (trocado pelo login na parte 11) | ✅ feito |
| 6 | Frontend base | Projeto Vite/React/TS + Tailwind, Motion, GSAP e Lenis; layout (menu lateral, topo, tema claro/escuro), rotas, cliente da API, seletor de usuário provisório, dashboard com contadores, tela dos cadastros simples | ✅ feito |
| 7 | Telas do operador | Lista de chamados (abas com totais, busca, filtros na URL, paginação) + tela do chamado (histórico, resposta/nota interna, status, finalizar com causa, transferir, tempo, terceiros, agenda, frases prontas, classificação, assumir, comentários com menção, anexos, log) | ✅ feito |
| 8 | Portal do solicitante | Abrir chamado escolhendo o assunto no catálogo (GET /api/catalogo) ou assunto livre, com orientação, anexos e resumo; operador abre em nome de outro, com canal, impacto/urgência e classificação manual; acompanhar e responder (telas da parte 7) | ✅ feito |
| 9 | Auto-categorias e prioridade | Catálogo → grupo/categoria/tipo; matriz Impacto × Urgência; importar cadastros completos do Desk; telas dos cadastros com campos próprios (sub-categorias, status, frases prontas, unidades, auto-categorias) | ⏳ |
| 10 | SLA | 1º atendimento + solução, calendário útil, pausa por status, escalonamento (APScheduler) | ⏳ |
| 11 | Login | Google Workspace (SSO) + perfis solicitante/operador/admin | ⏳ |
| 12 | Extras | Dashboard, agenda, aprovações, notificações (e-mail/WhatsApp), lista em tempo real (WebSocket) | ⏳ |
| 13 | Implantação | Publicação no servidor, backups, configuração de produção | ⏳ |

## Pré-requisitos na máquina de desenvolvimento
- Python 3.13 e uv (já instalados)
- Node.js (já instalado: v26) — a partir da parte 6
- SQL Server para o banco `ShoulderDesk` — opcional por enquanto (modo sem banco usa SQLite)
