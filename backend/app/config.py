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

    @property
    def usa_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
