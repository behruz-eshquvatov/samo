from typing import Annotated, Self
from uuid import UUID, uuid4

from fastapi import APIRouter, Query, Response
from geoalchemy2.elements import WKTElement
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import select

from samo.core.admin import AuthenticatedAdmin
from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guides.models import ContentCreation, ContentRevision, Guide
from samo.modules.guides.router import guide_details
from samo.modules.guides.schemas import (
    GuideCreate,
    GuideDetail,
    LocalizedStory,
    LocalizedTitle,
    VerifiedSource,
)
from samo.modules.places.models import Place
from samo.modules.places.repository import find_place
from samo.modules.places.schemas import CategoryCode, Coordinates, OpeningHours, PlaceDetail, Source
from samo.modules.places.service import place_details
from samo.modules.platform.catalog import DESTINATIONS_BY_ID

router = APIRouter(prefix="/admin", tags=["admin"])
DishCode = Annotated[
    str, StringConstraints(pattern=r"^[a-z0-9]+(?:[-_][a-z0-9]+)*$", max_length=40)
]


class PlaceCoordinates(Coordinates):
    model_config = ConfigDict(extra="forbid")

    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class PlaceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    destination_id: UUID
    category: CategoryCode
    names: LocalizedTitle
    descriptions: LocalizedStory
    coordinates: PlaceCoordinates
    identity_source: Source
    location_source: Source
    opening_hours: OpeningHours | None = None
    dishes: dict[DishCode, Source] = Field(default_factory=dict, max_length=32)
    wheelchair_accessible: bool | None = None
    accessibility_source: Source | None = None

    @model_validator(mode="after")
    def validate_accessibility(self) -> Self:
        if (self.wheelchair_accessible is None) != (self.accessibility_source is None):
            raise ValueError("Provide wheelchair access and its source together.")
        return self


class ContentPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_version: int = Field(strict=True, ge=1)
    published: bool | None = None

    @model_validator(mode="after")
    def require_changes(self) -> Self:
        changes = self.model_dump(exclude_unset=True, exclude={"expected_version"})
        if not changes or any(
            value is None and key != "opening_hours" for key, value in changes.items()
        ):
            raise ValueError(
                "Provide at least one content field. Only opening_hours can be cleared."
            )
        return self


class PlacePatch(ContentPatch):
    names: LocalizedTitle | None = None
    descriptions: LocalizedStory | None = None
    coordinates: PlaceCoordinates | None = None
    identity_source: Source | None = None
    location_source: Source | None = None
    opening_hours: OpeningHours | None = None


class GuidePatch(ContentPatch):
    titles: LocalizedTitle | None = None
    stories: LocalizedStory | None = None
    sources: list[VerifiedSource] | None = Field(default=None, min_length=1, max_length=12)
    radius_m: int | None = Field(default=None, ge=10, le=500)


class PlaceRevisionResponse(PlaceDetail):
    version: int
    published: bool


class GuideRevisionResponse(GuideDetail):
    version: int
    published: bool


def check_content_version(version: int, expected: int) -> None:
    if version != expected:
        raise ApiError(409, "content_version_conflict", f"Current content version is {version}.")


class AdminContentItem(BaseModel):
    id: UUID
    version: int
    published: bool
    titles: dict[str, str]


class AdminContentPage(BaseModel):
    items: list[AdminContentItem]
    next_cursor: UUID | None


async def content_page(
    resource: type[Place] | type[Guide],
    db: Database,
    published: bool | None,
    cursor: UUID | None,
    limit: int,
) -> AdminContentPage:
    query = select(resource)
    if published is not None:
        query = query.where(resource.published == published)
    if cursor is not None:
        query = query.where(resource.id > cursor)
    rows = (await db.scalars(query.order_by(resource.id).limit(limit + 1))).all()
    return AdminContentPage(
        items=[
            AdminContentItem(
                id=row.id,
                version=row.version,
                published=row.published,
                titles=row.names if isinstance(row, Place) else row.titles,
            )
            for row in rows[:limit]
        ],
        next_cursor=rows[limit - 1].id if len(rows) > limit else None,
    )


@router.get("/places", responses=problem_responses(401, 403))
async def list_places(
    db: Database,
    _admin: AuthenticatedAdmin,
    published: bool | None = None,
    cursor: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> AdminContentPage:
    return await content_page(Place, db, published, cursor, limit)


@router.get("/guides", responses=problem_responses(401, 403))
async def list_guides(
    db: Database,
    _admin: AuthenticatedAdmin,
    published: bool | None = None,
    cursor: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> AdminContentPage:
    return await content_page(Guide, db, published, cursor, limit)


def add_place(db: Database, payload: PlaceCreate, admin: str, *, published: bool) -> UUID:
    place_id = uuid4()
    fields = payload.model_dump(mode="json", exclude={"coordinates", "destination_id"})
    coordinates = payload.coordinates
    db.add(
        Place(
            id=place_id,
            destination_id=payload.destination_id,
            published=published,
            location=WKTElement(f"POINT({coordinates.lon} {coordinates.lat})", srid=4326),
            **fields,
        )
    )
    db.add(ContentCreation(resource_type="place", resource_id=place_id, staff_id=admin))
    return place_id


@router.post("/places", status_code=201, responses=problem_responses(401, 404))
async def create_place(
    payload: PlaceCreate, db: Database, admin: AuthenticatedAdmin, response: Response
) -> PlaceDetail:
    if payload.destination_id not in DESTINATIONS_BY_ID:
        raise ApiError(404, "destination_not_found", "The destination was not found.")
    place_id = add_place(db, payload, admin, published=True)
    result = await place_details(db, place_id, "en")
    await db.commit()
    response.headers["Location"] = f"/api/v1/places/{place_id}"
    return result


@router.post("/guides", status_code=201, responses=problem_responses(401, 404))
async def create_guide(
    payload: GuideCreate, db: Database, admin: AuthenticatedAdmin, response: Response
) -> GuideDetail:
    if (
        await db.get(Place, payload.place_id, with_for_update={"read": True, "key_share": True})
        is None
    ):
        raise ApiError(404, "place_not_found", "The place was not found.")
    guide_id = uuid4()
    db.add(
        Guide(
            id=guide_id,
            place_id=payload.place_id,
            **payload.model_dump(mode="json", exclude={"place_id"}),
        )
    )
    db.add(ContentCreation(resource_type="guide", resource_id=guide_id, staff_id=admin))
    result = await guide_details(guide_id, db, include_draft=True)
    await db.commit()
    response.headers["Location"] = f"/api/v1/guides/{guide_id}"
    return result


@router.patch("/places/{place_id}", responses=problem_responses(401, 403, 404, 409))
async def edit_place(
    place_id: UUID, payload: PlacePatch, db: Database, admin: AuthenticatedAdmin
) -> PlaceRevisionResponse:
    place = await db.get(Place, place_id, with_for_update=True)
    if place is None:
        raise ApiError(404, "place_not_found", "The place was not found.")
    check_content_version(place.version, payload.expected_version)
    row = await find_place(db, place_id, include_draft=True)
    assert row is not None
    _, lat, lon = row
    previous = {
        "coordinates": {"lat": lat, "lon": lon},
        **{
            field: getattr(place, field)
            for field in (
                "names",
                "descriptions",
                "identity_source",
                "location_source",
                "opening_hours",
                "published",
            )
        },
    }
    db.add(
        ContentRevision(
            resource_type="place",
            resource_id=place_id,
            version=place.version,
            staff_id=admin,
            previous=previous,
        )
    )
    for field, value in payload.model_dump(
        mode="json", exclude_unset=True, exclude={"expected_version", "coordinates"}
    ).items():
        setattr(place, field, value)
    if payload.coordinates:
        coordinates = payload.coordinates
        place.location = WKTElement(f"POINT({coordinates.lon} {coordinates.lat})", srid=4326)
    place.version += 1
    detail = await place_details(db, place_id, "en", include_draft=True)
    response = PlaceRevisionResponse(
        **detail.model_dump(), version=place.version, published=place.published
    )
    await db.commit()
    return response


@router.patch("/guides/{guide_id}", responses=problem_responses(401, 403, 404, 409))
async def edit_guide(
    guide_id: UUID, payload: GuidePatch, db: Database, admin: AuthenticatedAdmin
) -> GuideRevisionResponse:
    guide = await db.get(Guide, guide_id, with_for_update=True)
    if guide is None:
        raise ApiError(404, "guide_not_found", "The guide was not found.")
    check_content_version(guide.version, payload.expected_version)
    db.add(
        ContentRevision(
            resource_type="guide",
            resource_id=guide_id,
            version=guide.version,
            staff_id=admin,
            previous={
                field: getattr(guide, field)
                for field in ("titles", "stories", "sources", "radius_m", "published")
            },
        )
    )
    for field, value in payload.model_dump(
        mode="json", exclude_unset=True, exclude={"expected_version"}
    ).items():
        setattr(guide, field, value)
    guide.version += 1
    detail = await guide_details(guide_id, db, include_draft=True)
    response = GuideRevisionResponse(**detail.model_dump(), published=guide.published)
    await db.commit()
    return response
