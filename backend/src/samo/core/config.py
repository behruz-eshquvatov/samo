from typing import Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SAMO_", env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://samo:samo@127.0.0.1:5432/samo"
    access_token_ttl_seconds: int = Field(default=900, ge=1)
    guest_session_ttl_seconds: int = Field(default=2_592_000, ge=1)
    docs_enabled: bool = True

    @model_validator(mode="after")
    def validate_lifetimes(self) -> Self:
        if self.access_token_ttl_seconds >= self.guest_session_ttl_seconds:
            raise ValueError("The access token lifetime must be shorter than the session lifetime")
        return self
