"""Configurações da aplicação, lidas de variáveis de ambiente ou do arquivo .env."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Banco de dados (SQLAlchemy URL)
    #   Modo sem banco (padrão): sqlite:///./shoulderdesk_dev.db
    #   SQL Server:              mssql+pymssql://usuario:senha@servidor/ShoulderDesk
    database_url: str = "sqlite:///./shoulderdesk_dev.db"

    # Mostra o SQL gerado no console (útil em desenvolvimento)
    database_echo: bool = False

    # Pasta onde os anexos são gravados (o banco guarda só o caminho)
    anexos_dir: str = "./uploads"

    # Endereços do frontend autorizados a chamar a API
    cors_origins: list[str] = ["http://localhost:5173"]

    # Login (parte 11). "dev": seletor de usuários de teste (cabeçalho X-Usuario-Id).
    # "okta": login pelo Okta (OIDC); a API só aceita o token do Okta.
    auth_modo: str = "dev"
    # Servidor de autorização do Okta. Use um servidor "custom" (ex.: o "default"),
    # cujo token de acesso é um JWT que a API consegue conferir.
    #   ex.: https://shoulder.okta.com/oauth2/default
    okta_issuer: str = ""
    okta_client_id: str = ""  # app "Single-Page Application" no Okta
    okta_audience: str = "api://default"
    # Claim do token com o e-mail (no token de acesso do Okta o "sub" é o login = e-mail)
    okta_claim_email: str = "sub"
    # Primeira entrada pelo Okta: a pessoa é cadastrada sozinha como solicitante
    # (o admin ajusta perfil/unidade/equipes depois em Acessos). Bloqueados não entram.
    okta_cadastro_automatico: bool = True
    # Só cadastra sozinho e-mails destes domínios (vazio = qualquer um que o Okta deixar entrar)
    okta_dominios: list[str] = []
    # Claim do token com a unidade (loja/escritório) da pessoa: código ("001") ou nome.
    # A cada entrada o ShoulderDesk atualiza a unidade do usuário com ela. Vazio = não usa.
    okta_claim_unidade: str = "unidade"

    # Sugestão de solução por IA (protótipo). A IA só lê o banco e só atende os grupos abaixo.
    # Credencial: ANTHROPIC_API_KEY no .env/ambiente, ou "ant auth login" na máquina.
    ia_habilitada: bool = True
    ia_grupos: list[str] = ["Engenharia de Dados"]
    ia_modelo: str = "claude-sonnet-5-5"  # ou "claude-haiku-5-5" (mais barato)
    ia_esforco: str = "medium"  # low | medium | high: quanto a IA pensa (mais = melhor e mais caro)
    ia_max_consultas: int = 12  # limite de consultas por sugestão
    # Bancos que a IA pode consultar (só SELECT): nome -> URL do SQLAlchemy.
    # Em produção use um login SOMENTE LEITURA, ex.:
    #   IA_BANCOS={"dw": "mssql+pymssql://ia_leitura:senha@servidor/DW"}
    # Padrão: o banco de demonstração criado por "uv run python -m app.scripts.demo_dw".
    ia_bancos: dict[str, str] = {"dw_demo": "sqlite:///./dw_demo.db"}
    # O que tem em cada banco (ajuda a IA a saber onde procurar)
    ia_bancos_sobre: dict[str, str] = {
        "dw_demo": "Demonstração do DW: execuções das cargas (ETL), última atualização das tabelas, "
        "vendas por dia, envio de relatórios por e-mail e fluxos do BPM.",
    }
    # Tabelas liberadas por banco (ex.: {"dw": ["etl.Execucao", "bi.ControleCarga"]}). Sem lista = todas que o login vê.
    ia_tabelas: dict[str, list[str]] = {}

    # Chave (Fernet) que cifra os segredos dos webhooks no banco. Sem ela não se cadastra webhook.
    # Gere com: uv run python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    webhook_chave_segredo: str = ""

    # Tarefas em segundo plano (SLA, tarefas agendadas, webhooks). true = a própria API roda (dev).
    # Em produção use false e suba "uv run python -m app.worker" (veja CLAUDE.md).
    jobs_na_api: bool = True

    # Logs: console + arquivo rotativo nesta pasta (relativa a onde o processo roda; padrão backend/logs)
    log_dir: str = "./logs"
    log_nivel: str = "INFO"
    log_max_bytes: int = 5_000_000
    log_copias: int = 5

    @property
    def usa_okta(self) -> bool:
        return self.auth_modo == "okta"

    @property
    def usa_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
