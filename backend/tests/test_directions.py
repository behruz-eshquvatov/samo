import asyncio

import httpx
import pytest

from samo.core.config import Settings
from samo.core.errors import ApiError
from samo.modules.transport.directions import OSRMDirections
from samo.modules.transport.schemas import DirectionsQuery

QUERY = DirectionsQuery(
    origin_lon=69.23506,
    origin_lat=41.32677,
    destination_lon=69.2411,
    destination_lat=41.3375,
)


def route_with(handler):
    async def request():
        settings = Settings(osrm_walking_url="https://osrm.example.com/uz")
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as http:
            return await OSRMDirections(http, settings).route(QUERY)

    return asyncio.run(request())


def test_osrm_adapter_uses_lon_lat_and_returns_geojson():
    coordinates = [[69.23506, 41.32677], [69.2411, 41.3375]]

    def handle(request):
        assert request.url.path == "/uz/route/v1/foot/69.235060,41.326770;69.241100,41.337500"
        assert request.url.params["geometries"] == "geojson"
        return httpx.Response(
            200,
            json={
                "code": "Ok",
                "routes": [
                    {
                        "geometry": {"type": "LineString", "coordinates": coordinates},
                        "distance": 1520.5,
                        "duration": 1050.2,
                    }
                ],
            },
        )

    result = route_with(handle)
    assert result.model_dump(mode="json")["geometry"]["coordinates"] == coordinates
    assert result.distance_meters == 1520.5
    assert result.duration_seconds == 1050.2


@pytest.mark.parametrize(
    ("status", "payload", "expected_status", "code"),
    [
        (400, {"code": "NoSegment"}, 404, "route_not_found"),
        (200, {"code": "Ok", "routes": []}, 502, "routing_provider_error"),
        (503, {"message": "Offline"}, 502, "routing_provider_error"),
    ],
)
def test_osrm_adapter_maps_failures(status, payload, expected_status, code):
    with pytest.raises(ApiError) as failure:
        route_with(lambda _request: httpx.Response(status, json=payload))
    assert (failure.value.status_code, failure.value.code) == (expected_status, code)


def test_osrm_adapter_maps_timeouts():
    def timeout(request):
        raise httpx.ReadTimeout("slow provider", request=request)

    with pytest.raises(ApiError) as failure:
        route_with(timeout)
    assert (failure.value.status_code, failure.value.code) == (503, "routing_timeout")
