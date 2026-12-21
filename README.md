# ShoulderDesk

Sistema interno de chamados (helpdesk) da Shoulder.

## Estrutura

```
shoulderDesk/
├─ backend/                 API em Python (FastAPI + SQLAlchemy)
│  ├─ app/
│  │  ├─ main.py            criação da API, CORS, /health
│  │  ├─ config.py          configurações (.env)
│  │  ├─ db.py              conexão com o banco
│  │  ├─ models/            tabelas (parte 3)
│  │  └─ api/               rotas (parte 4 em diante)
│  ├─ tests/                testes (pytest)
│  ├─ pyproject.toml        dependências (gerenciadas pelo uv)
│  └─ .env.example          modelo de configuração
├─ database/                scripts SQL do banco ShoulderDesk (SQL Server)
├─ frontend/                aplicação React (parte 6)
├─ MAPEAMENTO_DESK.md       levantamento do Desk Manager atual
└─ PLANO.md                 partes do projeto e andamento
```

## Rodando a API

Pré-requisitos: Python 3.13 e [uv](https://docs.astral.sh/uv/).

```powershell
cd backend
uv sync                                         # instala as dependências
uv run uvicorn app.main:app --reload --port 8010
```

- http://localhost:8010/docs — documentação interativa da API
- `GET /health` — API no ar
- `GET /health/db` — testa a conexão com o banco

### Webhooks de saída: chave dos segredos

Os segredos dos webhooks ficam cifrados no banco. Defina `WEBHOOK_CHAVE_SEGREDO` (ambiente ou `backend/.env`);
sem ela o cadastro de webhook responde 503. Gere uma chave com:

```powershell
uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

A URL do webhook não pode apontar para endereço interno (loopback, redes privadas, metadata 169.254.x).

### Usuário (provisório, até o login da parte 11)

As rotas de chamados exigem o cabeçalho `X-Usuario-Id`. No modo sem banco:
`1` = Admin Teste, `2` = Operador Teste (grupo Sistemas), `3` = Loja Teste 01 (solicitante).
No `/docs`, o campo aparece em cada rota como **x-usuario-id**.
**Não publicar assim:** qualquer um pode se passar por outro usuário.

Anexos são gravados em `backend/uploads/` (configurável em `ANEXOS_DIR`).

## Rodando o frontend

Pré-requisito: Node.js. Com a API rodando (porta 8010), em outro terminal:

```powershell
cd frontend
npm install        # só na primeira vez
npm run dev
```

Abra **http://localhost:5180**. O Vite repassa `/api` para a API em `127.0.0.1:8010`.
A porta 5180 é fixa para não conflitar com outros projetos Vite (que usam a 5173).

Stack: React + TypeScript + Vite, Tailwind CSS, Motion, GSAP, Lenis, React Router, TanStack Query.
Como e por que as coisas animam: `frontend/MOVIMENTO.md`.
O usuário de teste é trocado no canto superior direito (provisório, até o login).

## Banco de dados

A URL do banco vem da variável `DATABASE_URL` (ou do arquivo `backend/.env`, ver `.env.example`).

- **Modo sem banco (padrão):** `sqlite:///./shoulderdesk_dev.db` — arquivo local, só para desenvolvimento.
- **SQL Server:** rode os scripts de `database/` e use
  `mssql+pymssql://usuario:senha@servidor/ShoulderDesk`.

O driver `pymssql` não precisa do driver ODBC da Microsoft instalado.

No modo sem banco, ao subir, a API cria as tabelas no SQLite e carrega os cadastros do Desk
(`app/seed.py`) + usuários fictícios (`admin@`, `operador@`, `loja01@exemplo.com`).
Para recomeçar do zero, apague `backend/shoulderdesk_dev.db`.

`app/seed.py` espelha `database/002_seed.sql` — se mudar um, mude o outro.

## Testes

```powershell
cd backend
uv run pytest
```

`tests/test_modelos_vs_script.py` compara os modelos com `database/001_schema.sql`
(tabelas, colunas, tipos, NULL/NOT NULL). Se alterar um, altere o outro.
