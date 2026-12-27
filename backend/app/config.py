"""Application settings loaded from environment variables / .env."""

from functools import lru_cache
import os
from pathlib import Path
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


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

    DATABASE_URL: str = _default_database_url()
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
        if not value:
            return _default_database_url()
        if value.startswith("postgres://"):
            return value.replace("postgres://", "postgresql+psycopg://", 1)
        if value.startswith("postgresql://"):
            return value.replace("postgresql://", "postgresql+psycopg://", 1)
        if value.startswith("mysql://"):
            return value.replace("mysql://", "mysql+pymysql://", 1)
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
