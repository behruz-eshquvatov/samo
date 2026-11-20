from datetime import datetime, timedelta

from samo.core.errors import ApiError
from samo.modules.places.hours import LOCAL_TIME
from samo.modules.transport.routing_schemas import GeoPoint


async def validate_revision_routes(result, before, plan, routing, request=None):
    mode = plan.constraints.local_routing_mode
    changed = {r.proposed.date: r.proposed for r in result.day_revisions if r.proposed}
    mode_available = routing is not None and mode in routing.modes()
    if not mode_available:
        result.warnings.append("local_route_duration_unverified")
        if plan.constraints.max_daily_walking_m is not None:
            result.conflicts.append("walking_limit_requires_routing")
        return
    total = 0.0
    measured = 0
    for day in changed.values():
        stops = [s for s in day.stops if s.status != "skipped" and s.scheduled_visit]
        change = getattr(request, "changes", None)
        current_location = getattr(change, "current_location", None)
        if current_location is not None and day.date == datetime.now(LOCAL_TIME).date():
            stops = [s for s in stops if s.status == "planned"]
        else:
            current_location = None
        offset = int(current_location is not None)
        if len(stops) + offset < 2:
            result.warnings.append("first_leg_origin_unknown")
            if plan.constraints.max_daily_walking_m is not None:
                result.conflicts.append("walking_limit_requires_complete_route")
            continue
        try:
            matrix = await routing.get_travel_time_matrix(
                ([current_location] if offset else [])
                + [GeoPoint(**s.place.coordinates.model_dump()) for s in stops],
                mode,
            )
        except ApiError as error:
            result.conflicts.append(error.code)
            continue
        if offset and stops:
            seconds = matrix.durations[0][1]
            if seconds is None:
                result.conflicts.append("current_location_unreachable")
            elif (
                datetime.now(LOCAL_TIME) + timedelta(seconds=seconds)
                > stops[0].scheduled_visit.starts_at
            ):
                result.conflicts.append("current_location_route_does_not_fit")
            else:
                total += seconds
                measured += 1
        for index in range(1, len(stops)):
            previous, current = stops[index - 1], stops[index]
            seconds = matrix.durations[index - 1 + offset][index + offset]
            if seconds is None:
                result.conflicts.append("local_stop_unreachable")
                continue
            total += seconds
            measured += 1
            visit = current.scheduled_visit.model_copy(
                update={
                    "travel_duration_s": seconds,
                    "travel_distance_m": matrix.distances[index - 1 + offset][index + offset]
                    if matrix.distances is not None
                    else None,
                    "routing_profile": mode,
                    "routing_graph_version": matrix.metadata.graph_version,
                    "travel_time_status": "estimated",
                }
            )
            for change in result.changes:
                if change.proposed.stop_id == current.stop_id:
                    change.proposed.scheduled_visit = visit
                    current.scheduled_visit = visit
            if previous.scheduled_visit.ends_at + timedelta(seconds=seconds, minutes=10) > (
                current.scheduled_visit.starts_at
            ):
                result.conflicts.append("local_route_does_not_fit")
        if plan.constraints.max_daily_walking_m is not None:
            # Complete-day walking includes the start and end legs, not only POI pairs.
            result.conflicts.append("walking_limit_requires_complete_route")
        for future in before:
            transfer = changed.get(future.date, future).arrival_transfer
            if transfer and transfer.option:
                departure = transfer.option.legs[0].departure_at
                if departure.astimezone(LOCAL_TIME).date() == day.date and future.date != day.date:
                    if stops[-1].scheduled_visit.ends_at + timedelta(hours=1) > departure:
                        result.conflicts.append("fixed_departure_conflict")
    result.updated_local_travel_duration_s = total if measured and not result.conflicts else None
    result.warnings.append("first_last_legs_and_station_access_unverified")
