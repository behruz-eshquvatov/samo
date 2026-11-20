from decimal import Decimal
from pathlib import Path
from typing import Self

from pydantic import AnyHttpUrl, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SAMO_", env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://samo:samo@127.0.0.1:5432/samo"
    access_token_ttl_seconds: int = Field(default=900, ge=1)
    guest_session_ttl_seconds: int = Field(default=2_592_000, ge=1)
    guest_requests_per_minute: int = Field(default=60, ge=1, le=1000)
    docs_enabled: bool = True
    transport_demo_enabled: bool = False
    rail_timetable_path: Path | None = None
    rail_weekly_timetable_path: Path | None = None
    bus_weekly_timetable_path: Path | None = None
    flight_timetable_path: Path | None = None
    osrm_walking_url: AnyHttpUrl | None = None
    osrm_driving_url: AnyHttpUrl | None = None
    plan_request_ttl_seconds: int = Field(default=86_400, ge=60, le=604_800)
    admin_token_hashes: dict[str, SecretStr] = Field(default_factory=dict)
    staff_read_only_ids: set[str] = Field(default_factory=set)
    language_provider_url: AnyHttpUrl | None = None
    language_provider_key: SecretStr | None = None
    language_provider_model: str | None = Field(default=None, min_length=1, max_length=100)
    language_provider_concurrency: int = Field(default=4, ge=1, le=32)
    language_input_usd_per_million: Decimal | None = Field(default=None, ge=0, max_digits=12)
    language_output_usd_per_million: Decimal | None = Field(default=None, ge=0, max_digits=12)
    webhook_signing_secret: SecretStr | None = None

    @field_validator("admin_token_hashes")
    @classmethod
    def validate_staff_credentials(cls, value: dict[str, SecretStr]) -> dict[str, SecretStr]:
        for staff_id, secret in value.items():
            digest = secret.get_secret_value()
            if (
                not staff_id.strip()
                or len(staff_id) > 100
                or (len(digest) != 64 or any(char not in "0123456789abcdef" for char in digest))
            ):
                raise ValueError(
                    "Staff credentials require a staff ID and a lowercase SHA-256 hash"
                )
        return value

    @field_validator("osrm_walking_url", "osrm_driving_url", "language_provider_url")
    @classmethod
    def validate_osrm_base(cls, value: AnyHttpUrl | None) -> AnyHttpUrl | None:
        if value is not None and any(
            part is not None
            for part in (value.username, value.password, value.query, value.fragment)
        ):
            raise ValueError("Provider URLs cannot contain credentials, a query, or a fragment")
        return value

    @model_validator(mode="after")
    def validate_lifetimes(self) -> Self:
        if self.access_token_ttl_seconds >= self.guest_session_ttl_seconds:
            raise ValueError("The access token lifetime must be shorter than the session lifetime")
        provider = (
            self.language_provider_url,
            self.language_provider_key,
            self.language_provider_model,
        )
        if any(item is not None for item in provider) and not all(provider):
            raise ValueError("Set the language provider URL, key, and model together")
        return self
