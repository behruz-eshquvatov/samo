from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

LanguageCode = Literal["uz", "ru", "en"]


class Language(BaseModel):
    code: LanguageCode
    name: str


class Languages(BaseModel):
    default: LanguageCode = "en"
    supported: list[Language]


class MapConfig(BaseModel):
    provider: Literal["openfreemap"] = "openfreemap"
    style_url: str
    attribution: str = "OpenFreeMap © OpenMapTiles; data © OpenStreetMap contributors"
    offline_enabled: bool = False
    custom_3d_verified: bool = False


class PublicConfig(BaseModel):
    api_version: Literal["v1"] = "v1"
    minimum_app_versions: dict[str, str | None]
    features: dict[str, bool]
    map: MapConfig | None = None


class Coverage(BaseModel):
    places: bool = False
    transport: bool = False
    accommodation: bool = False


class Destination(BaseModel):
    id: UUID
    slug: str
    names: dict[LanguageCode, str]
    timezone: str = "Asia/Tashkent"
    coverage: Coverage = Field(default_factory=Coverage)


class DestinationList(BaseModel):
    items: list[Destination]
    next_cursor: UUID | None = None
