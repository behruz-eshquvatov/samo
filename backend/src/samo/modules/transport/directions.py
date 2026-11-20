import asyncio
import logging
from collections import Counter, OrderedDict
from time import monotonic
from typing import Literal, Protocol
from uuid import uuid4

import httpx
from pydantic import BaseModel, Field, ValidationError

from samo.core.config import Settings
from samo.core.errors import ApiError
from samo.modules.transport.routing_schemas import (
    GeoPoint,
    OptimizedRoute,
    RoutingMetadata,
    SnappedPoint,
    TravelTimeMatrix,
)
from samo.modules.transport.schemas import (
    DirectionsMode,
    DirectionsQuery,
    DirectionsRoute,
    LineString,
    Nonnegative,
    RouteLeg,
)

logger = logging.getLogger(__name__)


class OSRMRoute(BaseModel):
    geometry: LineString
    duration: Nonnegative
    distance: Nonnegative
    legs: list[RouteLeg] = Field(default_factory=list)


class DirectionsProvider(Protocol):
    def modes(self) -> list[DirectionsMode]: ...
    async def route(self, query: DirectionsQuery) -> DirectionsRoute: ...
    async def get_travel_time_matrix(
        self, locations: list[GeoPoint], profile: DirectionsMode
    ) -> TravelTimeMatrix: ...
    async def optimize_stop_order(
        self,
        locations: list[GeoPoint],
        profile: DirectionsMode,
        *,
        roundtrip: bool = True,
        source: str = "first",
        destination: str = "any",
    ) -> OptimizedRoute: ...


class OSRMDirections:
    def __init__(self, client: httpx.AsyncClient, settings: Settings) -> None:
        self.client = client
        self.settings = settings
        self.base_urls = {
            "walking": settings.osrm_walking_url,
            "driving": settings.osrm_driving_url,
        }
        self.profiles = {
            "walking": settings.osrm_walking_profile,
            "driving": settings.osrm_driving_profile,
        }
        self.capacity = asyncio.Semaphore(settings.osrm_concurrency)
        self.cache: OrderedDict[tuple, tuple[float, TravelTimeMatrix]] = OrderedDict()
        self.metrics: Counter = Counter()
        self.window = monotonic()
        self.calls = 0

    def modes(self) -> list[DirectionsMode]:
        return [mode for mode, url in self.base_urls.items() if url is not None]

    def metadata(self, profile: DirectionsMode, payload: dict) -> RoutingMetadata:
        return RoutingMetadata(
            profile=profile,
            profile_name=self.profiles[profile],
            graph_version=payload.get("data_version") or self.settings.osrm_graph_version,
        )

    async def request(
        self, service: str, locations: list[GeoPoint], profile: DirectionsMode, params: dict
    ) -> dict:
        minimum = 1 if service == "nearest" else 2
        if not minimum <= len(locations) <= self.settings.osrm_max_coordinates:
            raise ApiError(422, "routing_coordinate_limit", "Unsupported number of coordinates.")
        points = [GeoPoint.model_validate(p) for p in locations]
        base = self.base_urls.get(profile)
        if base is None:
            raise ApiError(503, "routing_unavailable", "Routing for this mode is unavailable.")
        coordinates = ";".join(f"{p.lon:.6f},{p.lat:.6f}" for p in points)
        url = f"{str(base).rstrip('/')}/{service}/v1/{self.profiles[profile]}/{coordinates}"
        correlation = str(uuid4())
        started = monotonic()
        try:
            async with asyncio.timeout(20), self.capacity:
                for attempt in range(self.settings.osrm_retries + 1):
                    now = monotonic()
                    if now - self.window >= 60:
                        self.window, self.calls = now, 0
                    if self.calls >= self.settings.osrm_requests_per_minute:
                        raise ApiError(503, "routing_capacity", "Routing capacity is exhausted.")
                    self.calls += 1
                    self.metrics[f"{service}.requests"] += 1
                    try:
                        response = await self.client.get(
                            url,
                            params=params,
                            headers={"X-Request-ID": correlation},
                            timeout=httpx.Timeout(
                                self.settings.osrm_read_timeout,
                                connect=self.settings.osrm_connect_timeout,
                            ),
                        )
                        if response.status_code in {429, 502, 503, 504}:
                            if attempt < self.settings.osrm_retries:
                                await asyncio.sleep(0.1 * 2**attempt)
                                continue
                        if response.status_code not in {200, 400}:
                            raise routing_provider_error()
                        payload = response.json()
                        if not isinstance(payload, dict):
                            raise routing_provider_error()
                        code = payload.get("code")
                        if code in {"NoRoute", "NoSegment", "NoTrips"}:
                            raise ApiError(
                                404, "route_not_found", "No connected road route exists."
                            )
                        if code == "TooBig":
                            raise ApiError(
                                422, "routing_coordinate_limit", "Provider limit exceeded."
                            )
                        if code == "NotImplemented":
                            raise ApiError(
                                503, "routing_unsupported", "Provider capability unavailable."
                            )
                        if response.status_code != 200 or code != "Ok":
                            raise routing_provider_error()
                        self.metrics[f"{service}.ok"] += 1
                        return payload
                    except httpx.TransportError as error:
                        if attempt < self.settings.osrm_retries:
                            await asyncio.sleep(0.1 * 2**attempt)
                            continue
                        if isinstance(error, httpx.TimeoutException):
                            raise ApiError(503, "routing_timeout", "Routing timed out.") from None
                        raise routing_provider_error() from None
                    except ValueError:
                        raise routing_provider_error() from None
        except TimeoutError:
            self.metrics[f"{service}.errors"] += 1
            raise ApiError(503, "routing_timeout", "Routing timed out.") from None
        except ApiError:
            self.metrics[f"{service}.errors"] += 1
            raise
        finally:
            logger.info(
                "routing_request",
                extra={
                    "provider": "osrm",
                    "service": service,
                    "profile": profile,
                    "correlation_id": correlation,
                    "elapsed_ms": round((monotonic() - started) * 1000),
                },
            )

    async def route(self, query: DirectionsQuery) -> DirectionsRoute:
        payload = await self.request(
            "route",
            [
                GeoPoint(lat=query.origin_lat, lon=query.origin_lon),
                GeoPoint(lat=query.destination_lat, lon=query.destination_lon),
            ],
            query.mode,
            {"overview": "full", "geometries": "geojson", "steps": str(query.steps).lower()},
        )
        try:
            route = OSRMRoute.model_validate(payload["routes"][0])
            return DirectionsRoute(
                mode=query.mode,
                geometry=route.geometry,
                distance_meters=route.distance,
                duration_seconds=route.duration,
                legs=route.legs,
                graph_version=self.metadata(query.mode, payload).graph_version,
                profile_name=self.profiles[query.mode],
            )
        except (ValidationError, KeyError, IndexError, TypeError):
            raise routing_provider_error() from None

    async def get_travel_time_matrix(
        self, locations: list[GeoPoint], profile: DirectionsMode
    ) -> TravelTimeMatrix:
        locations = [GeoPoint.model_validate(p) for p in locations]
        key = (profile, tuple((p.lat, p.lon) for p in locations))
        cached = self.cache.get(key)
        if cached and cached[0] > monotonic():
            self.metrics["table.cache_hits"] += 1
            self.cache.move_to_end(key)
            return cached[1].model_copy(deep=True)
        annotations = "duration,distance" if self.settings.osrm_table_distances else "duration"
        payload = await self.request("table", locations, profile, {"annotations": annotations})
        try:
            matrix = TravelTimeMatrix(
                locations=locations,
                durations=payload["durations"],
                distances=payload.get("distances"),
                metadata=self.metadata(profile, payload),
            )
            if payload.get("fallback_speed_cells"):
                raise routing_provider_error()
            if self.settings.osrm_table_distances and matrix.distances is None:
                raise routing_provider_error()
        except (ValidationError, KeyError, TypeError):
            raise routing_provider_error() from None
        self.cache[key] = (monotonic() + self.settings.osrm_cache_seconds, matrix)
        self.cache.move_to_end(key)
        while len(self.cache) > 128:
            self.cache.popitem(last=False)
        return matrix.model_copy(deep=True)

    async def optimize_stop_order(
        self,
        locations: list[GeoPoint],
        profile: DirectionsMode,
        *,
        roundtrip: bool = True,
        source: Literal["first", "any"] = "first",
        destination: Literal["last", "any"] = "any",
    ) -> OptimizedRoute:
        # Conservative subset also supported by OSRM 5.5.1.
        if (
            source not in {"first", "any"}
            or destination not in {"last", "any"}
            or (not roundtrip and (source != "first" or destination != "last"))
        ):
            raise ApiError(422, "unsupported_trip_options", "Use roundtrip or fixed first/last.")
        payload = await self.request(
            "trip",
            locations,
            profile,
            {
                "roundtrip": str(roundtrip).lower(),
                "source": source,
                "destination": destination,
                "geometries": "geojson",
                "overview": "full",
                "steps": "false",
            },
        )
        try:
            waypoints = payload["waypoints"]
            if len(payload["trips"]) != 1 or len(waypoints) != len(locations):
                raise ValueError()
            indices = [w["waypoint_index"] for w in waypoints]
            if (
                any(w["trips_index"] != 0 for w in waypoints)
                or any(type(i) is not int for i in indices)
                or sorted(indices) != list(range(len(locations)))
            ):
                raise ValueError()
            order = sorted(range(len(locations)), key=lambda i: indices[i])
            if source == "first" and order[0] != 0:
                raise ValueError()
            if not roundtrip and destination == "last" and order[-1] != len(locations) - 1:
                raise ValueError()
            route = OSRMRoute.model_validate(payload["trips"][0])
            return OptimizedRoute(
                input_indices=order,
                geometry=route.geometry,
                duration_seconds=route.duration,
                distance_meters=route.distance,
                metadata=self.metadata(profile, payload),
            )
        except (ValueError, KeyError, IndexError, TypeError):
            raise routing_provider_error() from None

    async def snap_to_road(self, location: GeoPoint, profile: DirectionsMode) -> SnappedPoint:
        payload = await self.request("nearest", [location], profile, {"number": "1"})
        try:
            point = payload["waypoints"][0]
            lon, lat = point["location"]
            return SnappedPoint(
                location=GeoPoint(lat=lat, lon=lon),
                distance_meters=point["distance"],
                metadata=self.metadata(profile, payload),
            )
        except (ValidationError, KeyError, IndexError, TypeError, ValueError):
            raise routing_provider_error() from None


def routing_provider_error() -> ApiError:
    return ApiError(502, "routing_provider_error", "The routing service returned invalid data.")
