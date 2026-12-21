# ShoulderDesk — guia do projeto para os agentes

Sistema interno de chamados (help desk) da Shoulder, substituto do Desk Manager (shoulder.desk.ms).
Operadores atendem chamados abertos pelas lojas/escritórios, com catálogo, SLA, aprovações, agenda,
notificações e tempo real. Referências: `README.md` (como rodar), `PLANO.md` (partes e andamento),
`MAPEAMENTO_DESK.md` (como o Desk atual funciona), `frontend/MOVIMENTO.md` (animações/UX).

## Stack (o que é usado de verdade)

- **Backend:** Python 3.13 + FastAPI + SQLAlchemy 2 + Pydantic, dependências pelo **uv**. Testes com **pytest**.
- **Banco:** SQL Server (driver `pymssql`) em produção; em dev, **SQLite** (`backend/shoulderdesk_dev.db`).
  **Não há ferramenta de migrations** (nada de Alembic/Prisma): o schema é o script `database/001_schema.sql`.
- **Frontend:** React 19 + TypeScript + Vite, Tailwind 4, Motion, GSAP, Lenis, React Router, TanStack Query, `oidc-client-ts`.
- **Login:** Okta OIDC + PKCE (`AUTH_MODO=okta`). Sem isso, modo dev com usuários de teste pelo cabeçalho `X-Usuario-Id`.
- **E2E:** **Playwright** (só Chromium), testes em `e2e/` na raiz (dono: **qa**); veja "Como rodar e testar".
- **Não existem no projeto:** Prisma, Docker/docker compose, lint configurado, testes unitários de frontend.

## Como rodar e testar

```powershell
# Backend (porta 8010; docs em http://localhost:8010/docs)
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8010
uv run pytest            # conferido: 373 testes passam (~35 s), banco SQLite em memória
uv run python -m app.worker   # SLA, tarefas agendadas e webhooks fora da API (Ctrl+C encerra)

# Frontend (porta 5180 fixa; /api é repassado para 127.0.0.1:8010)
cd frontend
npm install
npm run dev
npx tsc --noEmit         # checagem de tipos (conferido: passa); é o "teste" do frontend
npm run build            # tsc + vite build (gera dist/, ignorado no git)
```

```powershell
# E2E (Playwright, Chromium, 1 worker). A suíte sobe a própria instância: API na 8011 com SQLite
# temporário (nasce com o seed a cada rodada) e Vite na 5181 (proxy /api -> 8011). Não usa 8010/5180
# nem backend/shoulderdesk_dev.db, então pode rodar com o ambiente de dev aberto.
cd e2e
npm install
npx playwright install chromium
npx playwright test                      # suíte inteira (~1,5 min)
npx playwright test testes/05-tags.spec.ts   # um arquivo
npx playwright show-report               # relatório HTML (e trace só dos testes que falharam)
```

O login nos testes é o modo dev (usuários do seed: Admin, Operador, Loja Teste 01), sem Okta.
`vite.config.ts` aceita `VITE_PORTA` e `VITE_API_ALVO` (padrão 5180 e 8010) só para isso.

**Segundo plano e produção.** Os loops de SLA/tarefas (60 s) e webhooks (10 s) rodam na própria API por padrão
(`JOBS_NA_API=true`, bom para o dev). Em produção: API com `JOBS_NA_API=false` e **1 worker do uvicorn** (os avisos em
tempo real/SSE ficam em memória do processo), mais `uv run python -m app.worker` como serviço do Windows (NSSM) ou
tarefa do Agendador de Tarefas ("ao iniciar", reiniciar em falha). Suba um worker só. A marcação de SLA é atômica,
então um processo a mais não duplica avisos, mas webhooks e tarefas agendadas não têm essa trava.
Logs: console + arquivo rotativo em `LOG_DIR` (padrão `backend/logs/`, fora do git): `api.log` e `worker.log`;
cada requisição tem um id (cabeçalho `X-Request-ID`, aceito do cliente se for válido) em todas as linhas dela.

Para recomeçar o banco de dev, apague `backend/shoulderdesk_dev.db` (a API recria e carrega o seed ao subir).

## Mapa de pastas → agente dono

Cada agente edita **só** as pastas que são dele. Precisa mexer fora? Peça ao dono (via orquestrador).

| Pasta / arquivo | Dono |
|---|---|
| `backend/app/api/` (rotas), `backend/app/services/` (regras), `backend/app/schemas/` | **backend** |
| `backend/app/main.py`, `config.py`, `db.py`, `auth_okta.py`, `tempo_real.py`, `codigo_chamado.py`, `scripts/demo_ia.py` | **backend** |
| `backend/tests/` (exceto os listados para dados), `backend/pyproject.toml`, `backend/uv.lock` | **backend** |
| `database/` (scripts SQL 000/001/002 e README) | **dados** |
| `backend/app/models/` (tabelas SQLAlchemy) | **dados** (decidido: o backend usa os models, mas toda mudança neles passa pelo dados) |
| `backend/app/seed.py` (a API o usa ao subir no SQLite), `backend/app/scripts/` (`importar_desk.py`, `reorganizar_catalogo.py`, `planos_catalogo.py`, `demo_dw.py`; scripts de linha de comando, rodam com `uv run python -m app.scripts.<nome>`) | **dados** |
| `backend/tests/test_modelos_vs_script.py`, `test_seed_e_codigo.py`, `test_importar_desk.py`, `test_reorganizar_catalogo.py` | **dados** |
| `frontend/` inteiro (`src/api`, `auth`, `components`, `layout`, `pages`, `ui`, configs, `MOVIMENTO.md`) | **frontend** |
| `e2e/` (a criar na raiz: testes de ponta a ponta pela interface, com Playwright) | **qa** |
| `backend/tests/integracao/` (a criar: fluxos completos pela API, vários endpoints em sequência) | **qa** |
| git, branches, commits, PRs; `.gitignore` | **github** |
| `README.md`, `PLANO.md`, `MAPEAMENTO_DESK.md`, `CLAUDE.md`, `.claude/` | **orquestrador** (só com pedido do usuário) |

Observações:
- Os testes em `backend/tests/test_api_*.py` já são de integração da API (TestClient + SQLite em memória);
  o **qa** cria os novos dele em `backend/tests/integracao/` usando as fixtures de `backend/tests/conftest.py`.
- E2E: **Playwright** em `e2e/` (`testes/*.spec.ts`, helpers em `testes/apoio.ts`); o **qa** mantém.
- Não versionados / não editar à mão: `backend/*.db`, `backend/uploads/`, `frontend/dist/`, `node_modules/`, `__pycache__/`.

## Convenções do código

- **Tudo em português**: nomes de módulos, funções, variáveis, rotas, mensagens e commits.
- **Backend:** rota em `app/api/<assunto>.py` com `APIRouter(prefix=..., tags=[...])` e `DB = Annotated[Session, Depends(get_db)]`;
  regra de negócio em `app/services/<assunto>.py` (rota fina, chama o serviço); helpers comuns em `app/api/comum.py`
  (`obter_ou_404`, `salvar`); usuário logado/perfil via `app/api/usuario_atual.py` (`admin_atual` etc.).
- **Testes:** um arquivo por área (`tests/test_api_<assunto>.py`), fixtures `client`/`db`/`engine` do `conftest.py`.
- **Banco:** mudança de tabela = mudar `database/001_schema.sql` (bloco **idempotente**, `IF OBJECT_ID ... IS NULL` /
  `COL_LENGTH`, que funcione em banco já existente) **e** `app/models/`; `test_modelos_vs_script.py` confere os dois.
  `app/seed.py` espelha `database/002_seed.sql`: mudou um, mude o outro. Datas em UTC; cadastros não são apagados (`Ativo = 0`).
- **Frontend:** cliente da API em `src/api/` (tipos em `tipos.ts`); telas em `src/pages/`; componentes base em `src/ui/`;
  alias `@` = `src/`; durações/curvas de animação só de `src/ui/movimento.ts`.
- **Padrão oficial de branch e commit** (decidido; o agente github segue este padrão):
- **Branches:** base dos PRs é a `main`. Nome `área/NN-nome`, em branches empilhadas quando preciso
  (ex.: `backend/05-scheduler`, `front/sino-avisos`). Nada de `feat/`/`fix/`.
- **Commits:** nada de Conventional Commits (`feat:`/`fix:`); o padrão é o do `git log`:
  `Área: descrição curta` em português, ex.: `Scheduler: tarefas agendadas sobre chamados parados (fechar / lembrar)`,
  `SLA: aviso no sino 15 min antes de vencer e ao vencer`. Corpo curto explicando o porquê, quando ajudar.

## Regras importantes

- **Nunca** commit ou push direto na `main`; sempre branch + PR. Nada de force push, `reset --hard`, `stash` ou `clean`. O merge do PR é feito pelo agente github depois de validar o PR.
- **Nunca** ler, exibir ou commitar arquivos `.env` (só `.env.example`). Segredos (Okta, banco, chave da Anthropic) ficam fora do código.
- **Nunca** usar dados reais em testes: usuários, lojas e chamados fictícios (`@exemplo.com`), banco SQLite em memória.
  Não conectar testes ao SQL Server da empresa nem ao Desk.
- **Webhooks:** o segredo é cifrado (Fernet) com a chave da variável de ambiente `WEBHOOK_CHAVE_SEGREDO`; sem ela o cadastro
  falha com 503 (nunca grava em texto puro). Nos testes, `conftest.py` define uma chave fixa de teste. A URL é conferida
  contra SSRF (cadastro e envio). Token de API `sdk_` não aciona a IA (rota `sugestao-ia` fora do alcance dos tokens).
- O modo `X-Usuario-Id` é só para desenvolvimento; não pode ir para produção.
- Rode `uv run pytest` (backend) e `npx tsc --noEmit` (frontend) antes de pedir commit; não entregue com teste quebrado.
