from functools import lru_cache
from pathlib import Path

from pydantic import AnyHttpUrl
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DIST = Path(__file__).resolve().parents[3] / "frontend" / "dist"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SAMO_PARTNER_", env_file=".env", extra="ignore")

    # Samo API that receives every /api/v1 call from the console.
    upstream_url: AnyHttpUrl = AnyHttpUrl("https://samo-backend-production.up.railway.app")
    # Built frontend served at /. Leave the folder missing during development.
    frontend_dist: Path = DEFAULT_DIST
    connect_timeout: float = 5.0
    # Uploads of up to 16 MiB pass through, so allow slow links.
    read_timeout: float = 120.0


@lru_cache
def get_settings() -> Settings:
    return Settings()
