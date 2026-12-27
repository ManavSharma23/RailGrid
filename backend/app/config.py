"""Application settings loaded from environment variables / .env."""

from functools import lru_cache
import os
from pathlib import Path
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent

INSECURE_DEFAULT_JWT_SECRETS = {
    "",
    "railview-dev-secret-change-in-production",
    "railview-dev-secret-change-in-production-9f4a2c",
    "railview-local-dev-secret-key-2026-x7k9p2",
}


def _default_database_url() -> str:
    if os.environ.get("VERCEL"):
        return "sqlite:////tmp/railview.db"
    return "mysql+pymysql://root@127.0.0.1:3306/railview"


class Settings(BaseSettings):
    """Typed runtime configuration for RailView backend."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ENVIRONMENT: str = "development"
    DATABASE_URL: str = _default_database_url()
    DB_SSL_MODE: str = ""
    JWT_SECRET_KEY: str = "railview-dev-secret-change-in-production"
    JWT_EXPIRE_HOURS: int = 24
    HOLD_TTL_SECONDS: int = 300
    MAX_HELD_SEATS_PER_USER: int = 6

    RAIL_API_URL: str = "https://api.railradar.in"
    RAIL_API_KEY: str = ""
    RAIL_API_HOST: str = ""

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            return _default_database_url()
        if cleaned.startswith("postgres://"):
            return cleaned.replace("postgres://", "postgresql+psycopg://", 1)
        if cleaned.startswith("postgresql://"):
            return cleaned.replace("postgresql://", "postgresql+psycopg://", 1)
        if cleaned.startswith("mysql://"):
            return cleaned.replace("mysql://", "mysql+pymysql://", 1)
        return cleaned

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.strip().lower() == "production"

    @property
    def has_insecure_jwt_secret(self) -> bool:
        return self.JWT_SECRET_KEY.strip() in INSECURE_DEFAULT_JWT_SECRETS

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip().rstrip("/")
            for origin in self.CORS_ORIGINS.split(",")
            if origin.strip().rstrip("/")
        ]

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
