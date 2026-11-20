from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, StringConstraints

from samo.modules.places.schemas import Coordinates, Source
from samo.modules.platform.schemas import LanguageCode

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
Story = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=8000)]


class LocalizedTitle(BaseModel):
    model_config = ConfigDict(extra="forbid")

    en: Title
    ru: Title
    uz: Title


class LocalizedStory(BaseModel):
    model_config = ConfigDict(extra="forbid")

    en: Story
    ru: Story
    uz: Story


class VerifiedSource(Source):
    url: HttpUrl
    data_status: Literal["verified"]


class GuideCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    place_id: UUID
    titles: LocalizedTitle
    stories: LocalizedStory
    sources: list[VerifiedSource] = Field(min_length=1, max_length=12)
    radius_m: int = Field(default=75, ge=10, le=500)


class GuideQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    consent_location: Literal["true"]
    radius_m: int = Field(default=2000, ge=1, le=20_000)
    language: LanguageCode = "en"
    limit: int = Field(default=20, ge=1, le=100)
    cursor: UUID | None = None


class GuideTrigger(BaseModel):
    guide_id: UUID
    place_id: UUID
    title: str
    coordinates: Coordinates
    radius_m: int
    version: int = Field(default=1, ge=1)


class NearbyGuide(GuideTrigger):
    distance_m: float


class GuideDetail(GuideTrigger):
    language: LanguageCode
    story: str
    sources: list[VerifiedSource]


class NearbyGuides(BaseModel):
    items: list[NearbyGuide]
    next_cursor: UUID | None
