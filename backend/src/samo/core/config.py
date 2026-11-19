from pathlib import Path
from typing import Self

from pydantic import AnyHttpUrl, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SAMO_", env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://samo:samo@127.0.0.1:5432/samo"
    access_token_ttl_seconds: int = Field(default=900, ge=1)
    guest_session_ttl_seconds: int = Field(default=2_592_000, ge=1)
    docs_enabled: bool = True
    transport_demo_enabled: bool = False
    rail_timetable_path: Path | None = None
    rail_weekly_timetable_path: Path | None = None
    bus_weekly_timetable_path: Path | None = None
    flight_timetable_path: Path | None = None
    osrm_walking_url: AnyHttpUrl | None = None
    osrm_driving_url: AnyHttpUrl | None = None
    plan_request_ttl_seconds: int = Field(default=86_400, ge=60, le=604_800)

    @field_validator("osrm_walking_url", "osrm_driving_url")
    @classmethod
    def validate_osrm_base(cls, value: AnyHttpUrl | None) -> AnyHttpUrl | None:
        if value is not None and any(
            part is not None
            for part in (value.username, value.password, value.query, value.fragment)
        ):
            raise ValueError("OSRM base URLs cannot contain credentials, a query, or a fragment")
        return value

    @model_validator(mode="after")
    def validate_lifetimes(self) -> Self:
        if self.access_token_ttl_seconds >= self.guest_session_ttl_seconds:
            raise ValueError("The access token lifetime must be shorter than the session lifetime")
        return self
