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

    @property
    def usa_okta(self) -> bool:
        return self.auth_modo == "okta"

    @property
    def usa_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
