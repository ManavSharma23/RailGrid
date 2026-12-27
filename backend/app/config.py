"""Application settings loaded from environment variables / .env."""

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Typed runtime configuration for RailView backend."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str = f"sqlite:///{BACKEND_DIR / 'railview.db'}"
    JWT_SECRET_KEY: str = "railview-dev-secret-change-in-production"
    JWT_EXPIRE_HOURS: int = 24
    HOLD_TTL_SECONDS: int = 300
    MAX_HELD_SEATS_PER_USER: int = 6

    RAIL_API_URL: str = ""
    RAIL_API_KEY: str = ""
    RAIL_API_HOST: str = ""

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
