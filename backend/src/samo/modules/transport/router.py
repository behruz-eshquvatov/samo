from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict
from sqlalchemy import select

from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.platform.catalog import DESTINATIONS_BY_ID
from samo.modules.transport.directions import DirectionsProvider
from samo.modules.transport.models import TransportDisruption
from samo.modules.transport.rail import TransportProvider
from samo.modules.transport.schemas import (
    DirectionsQuery,
    DirectionsRoute,
    TransportCapabilities,
    TransportOption,
    TransportResults,
    TransportSearch,
)

router = APIRouter(tags=["transport"])


class DisruptionItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    operator: str
    service_number: str | None = None
    mode: str
    severity: str
    summary: str
    description: str
    valid_from: AwareDatetime
    valid_through: AwareDatetime | None = None
    source: dict


def get_transport_provider(request: Request) -> TransportProvider:
    return request.app.state.transport_provider


def get_directions_provider(request: Request) -> DirectionsProvider:
    return request.app.state.directions_provider


Intercity = Annotated[TransportProvider, Depends(get_transport_provider)]
Directions = Annotated[DirectionsProvider, Depends(get_directions_provider)]


@router.get("/transport/modes")
async def get_modes(transport: Intercity, directions: Directions) -> TransportCapabilities:
    return TransportCapabilities(
        corridors=transport.corridors(), directions_modes=directions.modes()
    )


@router.get("/transport/search", responses=problem_responses(401, 404))
async def search_transport(
    query: Annotated[TransportSearch, Query()], transport: Intercity, _guest: AuthenticatedGuest
) -> TransportResults:
    if query.origin_id == query.destination_id:
        raise ApiError(422, "same_destination", "Origin and destination must be different cities.")
    if query.origin_id not in DESTINATIONS_BY_ID or query.destination_id not in DESTINATIONS_BY_ID:
        raise ApiError(404, "destination_not_found", "An origin or destination was not found.")
    return await transport.search(query)


@router.get("/transport/departures", responses=problem_responses(401, 404))
async def published_departures(
    query: Annotated[TransportSearch, Query()], transport: Intercity, guest: AuthenticatedGuest
) -> TransportResults:
    result = await search_transport(query, transport, guest)
    if result.status == "illustrative":
        return result.model_copy(
            update={"status": "unavailable", "items": [], "warnings": ["no_published_departures"]}
        )
    return result.model_copy(
        update={"items": [item for item in result.items if item.data_status != "illustrative"]}
    )


@router.get("/transport/options/{option_id}", responses=problem_responses(401, 404))
async def get_option(
    option_id: UUID, transport: Intercity, _guest: AuthenticatedGuest
) -> TransportOption:
    option = await transport.get_option(option_id)
    if option is None:
        raise ApiError(404, "transport_option_not_found", "The transport option was not found.")
    return option


@router.get("/transport/disruptions", responses=problem_responses(401))
async def transport_disruptions(
    db: Database,
    _guest: AuthenticatedGuest,
    mode: str | None = None,
) -> list[DisruptionItem]:
    query = select(TransportDisruption).order_by(TransportDisruption.valid_from.desc())
    if mode is not None:
        query = query.where(TransportDisruption.mode == mode)
    records = (await db.execute(query)).scalars().all()
    return [
        DisruptionItem(
            id=d.id,
            operator=d.operator,
            service_number=d.service_number,
            mode=d.mode,
            severity=d.severity,
            summary=d.summary,
            description=d.description,
            valid_from=d.valid_from,
            valid_through=d.valid_through,
            source=d.source,
        )
        for d in records
    ]


@router.get("/routes/directions", responses=problem_responses(401, 404, 502, 503))
async def get_directions(
    query: Annotated[DirectionsQuery, Query()],
    directions: Directions,
    db: Database,
    _guest: AuthenticatedGuest,
) -> DirectionsRoute:
    # Release the transaction opened by guest authentication before contacting OSRM.
    await db.rollback()
    return await directions.route(query)
