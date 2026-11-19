from typing import Protocol

import httpx
from pydantic import AnyHttpUrl, BaseModel, Field, ValidationError

from samo.core.config import Settings
from samo.core.errors import ApiError
from samo.modules.transport.schemas import (
    DirectionsMode,
    DirectionsQuery,
    DirectionsRoute,
    LineString,
    Nonnegative,
)


class OSRMRoute(BaseModel):
    geometry: LineString
    duration: Nonnegative
    distance: Nonnegative


class OSRMResponse(BaseModel):
    code: str
    routes: list[OSRMRoute] = Field(default_factory=list)


class DirectionsProvider(Protocol):
    def modes(self) -> list[DirectionsMode]: ...

    async def route(self, query: DirectionsQuery) -> DirectionsRoute: ...


class OSRMDirections:
    def __init__(self, client: httpx.AsyncClient, settings: Settings) -> None:
        self.client = client
        self.base_urls: dict[DirectionsMode, AnyHttpUrl | None] = {
            "walking": settings.osrm_walking_url,
            "driving": settings.osrm_driving_url,
        }

    def modes(self) -> list[DirectionsMode]:
        return [mode for mode, base_url in self.base_urls.items() if base_url is not None]

    async def route(self, query: DirectionsQuery) -> DirectionsRoute:
        base_url = self.base_urls[query.mode]
        if base_url is None:
            raise ApiError(503, "routing_unavailable", "Routing for this mode is unavailable.")

        profile = "foot" if query.mode == "walking" else "driving"
        points = (
            f"{query.origin_lon:.6f},{query.origin_lat:.6f};"
            f"{query.destination_lon:.6f},{query.destination_lat:.6f}"
        )
        url = f"{str(base_url).rstrip('/')}/route/v1/{profile}/{points}"
        try:
            response = await self.client.get(
                url, params={"overview": "full", "geometries": "geojson", "steps": "false"}
            )
            if response.status_code not in {200, 400}:
                response.raise_for_status()
            payload = OSRMResponse.model_validate_json(response.content)
        except httpx.TimeoutException:
            raise ApiError(503, "routing_timeout", "The routing service timed out.") from None
        except (httpx.HTTPError, ValidationError):
            raise routing_provider_error() from None

        if payload.code in {"NoRoute", "NoSegment"}:
            raise ApiError(404, "route_not_found", "No route was found for these points.")
        if response.status_code != 200 or payload.code != "Ok" or not payload.routes:
            raise routing_provider_error()

        route = payload.routes[0]
        return DirectionsRoute(
            mode=query.mode,
            geometry=route.geometry,
            distance_meters=route.distance,
            duration_seconds=route.duration,
        )


def routing_provider_error() -> ApiError:
    return ApiError(502, "routing_provider_error", "The routing service did not return a route.")
