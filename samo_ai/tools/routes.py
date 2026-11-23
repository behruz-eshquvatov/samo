"""Routing through OSRM (Open Source Routing Machine). No Google Maps.

`OSRMRouteProvider` calls the OSRM Route API:
    GET {base}/route/v1/{profile}/{lng},{lat};{lng},{lat}?overview=simplified&geometries=geojson
`MockRouteProvider` estimates from straight-line distance and marks the result as an estimate.
"""

from __future__ import annotations

import logging
from typing import Literal, Protocol

import httpx
from pydantic import BaseModel

from samo_ai.nlp.bearing import STREET_DETOUR_FACTOR, WALK_METERS_PER_MINUTE, haversine_m
from samo_ai.voice.cache import Cache, make_key

logger = logging.getLogger(__name__)
RouteMode = Literal["walking", "driving"]
DRIVING_METERS_PER_MINUTE = 400  # about 24 km/h in city traffic


class RouteError(Exception):
    pass


class RouteResult(BaseModel):
    mode: RouteMode
    distance_m: float
    duration_s: float
    geometry: dict  # GeoJSON LineString
    estimate: bool
    source: str

    def compact(self) -> dict:
        return {
            "mode": self.mode,
            "distance_km": round(self.distance_m / 1000, 1),
            "duration_min": max(1, round(self.duration_s / 60)),
            "estimate": self.estimate,
            "source": self.source,
        }


class RouteProvider(Protocol):
    def modes(self) -> list[RouteMode]: ...
    async def route(self, origin: tuple[float, float], destination: tuple[float, float], mode: RouteMode) -> RouteResult: ...


class MockRouteProvider:
    """Straight-line estimate with a street detour factor. Always labelled as an estimate."""

    def modes(self) -> list[RouteMode]:
        return ["walking", "driving"]

    async def route(self, origin, destination, mode) -> RouteResult:
        distance = haversine_m(*origin, *destination) * STREET_DETOUR_FACTOR
        speed = WALK_METERS_PER_MINUTE if mode == "walking" else DRIVING_METERS_PER_MINUTE
        return RouteResult(
            mode=mode,
            distance_m=distance,
            duration_s=distance / speed * 60,
            geometry={"type": "LineString", "coordinates": [[origin[1], origin[0]], [destination[1], destination[0]]]},
            estimate=True,
            source="straight-line estimate",
        )


class OSRMRouteProvider:
    """OSRM Route API, one server (or profile) per mode, with a short cache."""

    def __init__(self, urls: dict[str, str | None], profiles: dict[str, str], cache: Cache,
                 client: httpx.AsyncClient | None = None) -> None:
        self._urls = {mode: url.rstrip("/") for mode, url in urls.items() if url}
        self._profiles = profiles
        self._cache = cache
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(5.0, connect=2.0))

    def modes(self) -> list[RouteMode]:
        return list(self._urls)  # type: ignore[return-value]

    async def route(self, origin, destination, mode) -> RouteResult:
        if mode not in self._urls:
            raise RouteError(f"{mode} routing is not configured")
        coordinates = f"{origin[1]:.6f},{origin[0]:.6f};{destination[1]:.6f},{destination[0]:.6f}"
        url = f"{self._urls[mode]}/route/v1/{self._profiles[mode]}/{coordinates}"
        key = make_key("osrm", url)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        try:
            response = await self._client.get(url, params={"overview": "simplified", "geometries": "geojson", "steps": "false"})
        except httpx.HTTPError as error:
            raise RouteError("routing service unreachable") from error
        if response.status_code >= 500:
            raise RouteError(f"routing service failed ({response.status_code})")
        body = response.json()
        if body.get("code") != "Ok" or not body.get("routes"):
            raise RouteError(f"no route found ({body.get('code', response.status_code)})")
        best = body["routes"][0]
        result = RouteResult(
            mode=mode,
            distance_m=float(best["distance"]),
            duration_s=float(best["duration"]),
            geometry=best["geometry"],
            estimate=False,
            source="OSRM (OpenStreetMap data)",
        )
        self._cache.set(key, result, ttl_s=600)
        return result


class FallbackRouteProvider:
    """Use OSRM; if it fails, fall back to the labelled straight-line estimate."""

    def __init__(self, primary: RouteProvider, fallback: RouteProvider) -> None:
        self.primary = primary
        self.fallback = fallback

    def modes(self) -> list[RouteMode]:
        return self.fallback.modes()

    async def route(self, origin, destination, mode) -> RouteResult:
        try:
            return await self.primary.route(origin, destination, mode)
        except RouteError as error:
            logger.warning("OSRM failed (%s); using an estimate", error)
            return await self.fallback.route(origin, destination, mode)
