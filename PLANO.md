# Plano de construção — ShoulderDesk

Stack: **Python 3.13 + FastAPI + SQLAlchemy 2 + SQL Server** (driver pymssql) no backend,
**React + TypeScript (Vite)** no frontend. Dependências Python gerenciadas pelo **uv**.
Referência funcional: [MAPEAMENTO_DESK.md](MAPEAMENTO_DESK.md).

Cada parte é entregue e revisada antes de começar a próxima.

| # | Parte | Entrega | Status |
|---|---|---|---|
| 1 | Estrutura do projeto | Repositório, projeto Python (uv), API mínima com `/health` e `/health/db`, modo sem banco (SQLite), testes | ✅ feito (refeito em Python) |
| 2 | Banco de dados | Script SQL do schema (cadastros, chamado, interação, anexo, log) + carga inicial com os valores atuais do Desk | ✅ scripts prontos (falta executar num SQL Server) |
| 3 | Modelos | Modelos SQLAlchemy das tabelas (29 na entrega; 32 com os campos extras), carga inicial do modo sem banco, gerador do código do chamado, teste que compara os modelos com o script SQL | ✅ feito |
| 4 | API de cadastros | Listar/criar/alterar/desativar: categorias, sub-categorias, tipos, canais, tipos de ocorrência, formas de atendimento, status, causas, grupos, terceiros, catálogos, frases prontas, unidades; consulta de prioridades e matriz | ✅ feito |
| 5 | API de chamados | Abrir, listar com filtros/abas, contadores, detalhe, interação (status/transferência/causa), assumir, reclassificar, comentário interno, anexos, log. Usuário provisório via cabeçalho `X-Usuario-Id` (trocado pelo login na parte 11) | ✅ feito |
| 6 | Frontend base | Projeto Vite/React/TS + Tailwind, Motion, GSAP e Lenis; layout (menu lateral, topo, tema claro/escuro), rotas, cliente da API, seletor de usuário provisório, dashboard com contadores, tela dos cadastros simples | ✅ feito |
| 7 | Telas do operador | Lista de chamados (abas com totais, busca, filtros na URL, paginação) + tela do chamado (histórico, resposta/comentário interno, status, finalizar com causa, transferir, tempo, terceiros, agenda, frases prontas, classificação, assumir, comentários com menção, anexos, log) | ✅ feito |
| 8 | Portal do solicitante | Abrir chamado escolhendo o assunto no catálogo (GET /api/catalogo) ou assunto livre, com orientação, anexos e resumo; operador abre em nome de outro, com canal, impacto/urgência e classificação manual; acompanhar e responder (telas da parte 7) | ✅ feito |
| 9 | Auto-categorias e prioridade | Catálogo → grupo/categoria/tipo; matriz Impacto × Urgência; **campos extras por assunto** e anexo obrigatório; "Criar Chamado" igual ao portal do Desk (modo Lista/Blocos, aviso de repetição, continuar criando); importar cadastros completos do Desk (228 assuntos, 81 campos extras); telas dos cadastros com campos próprios (sub-categorias, status, frases prontas, unidades, auto-categorias) | ✅ feito (importação: `uv run python -m app.scripts.importar_desk <json>`; Criar Chamado guiado por Setor → Área → Assunto) |
| 10 | SLA | Um prazo para o chamado inteiro (abertura até a solução), calendário útil (expediente + feriados, horário de Brasília), pausa por status, verificação de vencidos a cada minuto (registra no histórico), tela SLA em Cadastros, SLA na lista e no chamado (só operadores) | ✅ feito; avisar alguém quando vence (escalonamento por e-mail/WhatsApp) fica para as notificações da parte 12 |
| 11 | Login e acessos | **Okta (OIDC + PKCE)** + perfis solicitante/operador/admin; tela Acessos (admin dá/bloqueia acesso pelo e-mail, define perfil, unidade e equipes; não deixa ficar sem administrador) | 🚧 código pronto e testado; falta criar o app no Okta e preencher o `.env` |
| 12 | Extras | Dashboard (feito: indicadores e gráficos) e tela Início, agenda, aprovações, notificações (e-mail/WhatsApp), lista em tempo real (WebSocket) | 🚧 Dashboard, Início e **notificações no sistema** (sino no topo: novo chamado na fila, resposta, status, transferência, assumido, menção, SLA vencido) feitos; **agenda** feita (agendar/remarcar/desmarcar no chamado, status Agendamento pausa o SLA, tela Agenda da semana: meus/equipe/todos); **Dashboard por equipe** (coordenador vê a equipe dele, com tabela por pessoa, e a visão geral; operador só a própria equipe); **aprovações** (operador pede a uma ou mais pessoas, juntas ou em sequência; assunto que exige aprovação já abre pedindo aos aprovadores do cadastro; status Aguardando Aprovação pausa o SLA; aprovar/reprovar no chamado ou na tela Aprovações, reprovar exige motivo); **imagem de cada equipe** (ícone no cadastro de Grupos, no Criar Chamado e no Dashboard); **tempo real** (Server-Sent Events em /api/eventos: listas, chamado aberto, aprovações e sino se atualizam na hora; indicador "Ao vivo" no topo; central na memória, então em produção 1 worker ou um canal compartilhado); **catálogo reorganizado** (de ~205 para 124 assuntos, script `reorganizar_catalogo`); falta e-mail/WhatsApp |
| 13 | Implantação | Publicação no servidor, backups, configuração de produção; **importar o histórico de chamados do Desk** para o banco do ShoulderDesk quando o SQL Server estiver conectado (decidido em 16/12/2026) | ⏳ |

## Pré-requisitos na máquina de desenvolvimento
- Python 3.13 e uv (já instalados)
- Node.js (já instalado: v26) — a partir da parte 6
- SQL Server para o banco `ShoulderDesk` — opcional por enquanto (modo sem banco usa SQLite)

## Login pelo Okta (parte 11)

O Okta confere quem é a pessoa (pelo e-mail). Na **primeira entrada** ela é cadastrada sozinha como
**solicitante**; depois o administrador ajusta perfil, unidade e equipes na tela **Acessos** (ou bloqueia —
bloqueado vê "Seu acesso está bloqueado"). Quem vai ser operador pode ser cadastrado antes em "Dar acesso".
Opcional no `.env`: `OKTA_CADASTRO_AUTOMATICO=false` (só entra quem foi cadastrado) e
`OKTA_DOMINIOS=["shoulder.com.br"]` (cadastro automático só para esses domínios).

**No Okta (admin do Okta):**
1. Applications → Create App Integration → **OIDC** → **Single-Page Application**.
2. Grant type: **Authorization Code** (o PKCE é automático para SPA).
3. Sign-in redirect URI: `https://<endereço do ShoulderDesk>/login/callback` (em teste: `http://localhost:5180/login/callback`).
4. Sign-out redirect URI: `https://<endereço do ShoulderDesk>` (em teste: `http://localhost:5180`).
5. Trusted Origins (Security → API): o endereço do ShoulderDesk, com **CORS** marcado.
6. Assignments: quem pode usar (ex.: todos da empresa). Quem o Okta deixar entrar vira solicitante no 1º acesso.
7. Authorization server: usar um servidor *custom* (ex.: `default`), cujo token de acesso é um JWT que a API confere.
8. Nesse servidor, criar a claim **`unidade`** no token de acesso com o código (ou nome) da loja/escritório
   da pessoa (ex.: atributo `department` ou um atributo próprio do perfil). O ShoulderDesk atualiza a unidade
   do usuário a cada entrada; ela não é editada à mão.

**No `.env` da API:**
```
AUTH_MODO=okta
OKTA_ISSUER=https://<dominio>.okta.com/oauth2/default
OKTA_CLIENT_ID=<Client ID do app>
OKTA_AUDIENCE=api://default
OKTA_CLAIM_EMAIL=sub   # no token de acesso do Okta o "sub" é o login (e-mail)
OKTA_CLAIM_UNIDADE=unidade   # código ("001" ou "1") ou nome da unidade
```
Sem `AUTH_MODO=okta` a API fica no modo de desenvolvimento (usuários de teste pelo cabeçalho `X-Usuario-Id`),
que **nunca** deve ir para produção.
