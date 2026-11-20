from datetime import datetime

from samo.core.errors import ApiError
from samo.modules.places.hours import LOCAL_TIME, availability_on
from samo.modules.places.repository import invalid_cursor
from samo.modules.places.schemas import PlacePage
from samo.modules.transport.routing_schemas import GeoPoint


def candidate_limit(routing):
    settings = getattr(routing, "settings", None)
    return min(24, getattr(settings, "osrm_max_coordinates", 25) - 1)


async def rank_travel(items, filters, routing):
    now = datetime.now(LOCAL_TIME)
    eligible = []
    for item in items:
        hours = availability_on(item.opening_hours, now.date())
        if hours.status == "published_closed":
            continue
        if hours.status == "published_open" and not hours.opens_at <= now < hours.closes_at:
            continue
        eligible.append(item.model_copy(deep=True))
    if eligible:
        try:
            matrix = await routing.get_travel_time_matrix(
                [GeoPoint(lat=filters.lat, lon=filters.lon)]
                + [GeoPoint(**p.coordinates.model_dump()) for p in eligible],
                filters.routing_profile,
            )
            for index, item in enumerate(eligible, 1):
                item.routing_profile = filters.routing_profile
                item.travel_duration_s = matrix.durations[0][index]
                item.road_distance_m = matrix.distances[0][index] if matrix.distances else None
                item.travel_time_status = (
                    "estimated" if item.travel_duration_s is not None else "unreachable"
                )
        except ApiError:
            for item in eligible:
                item.routing_profile = filters.routing_profile
                item.travel_time_status = "unavailable"
    eligible.sort(
        key=lambda item: (
            item.travel_time_status != "estimated",
            -len(getattr(item, "reasons", [])),
            item.travel_duration_s if item.travel_duration_s is not None else float("inf"),
            str(item.place_id),
        )
    )
    if filters.cursor:
        position = next((i for i, p in enumerate(eligible) if p.place_id == filters.cursor), None)
        if position is None:
            raise invalid_cursor()
        eligible = eligible[position + 1 :]
    page = eligible[: filters.limit]
    return PlacePage(
        items=page,
        next_cursor=page[-1].place_id if len(eligible) > filters.limit else None,
        ranking_scope="bounded_road_candidates",
    )
