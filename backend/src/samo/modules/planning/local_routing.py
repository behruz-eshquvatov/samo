"""Bounded time-window search: at most eight candidates and three visits per day."""

from datetime import datetime, time, timedelta
from itertools import permutations

from samo.core.errors import ApiError
from samo.modules.places.hours import LOCAL_TIME, availability_on
from samo.modules.planning.schemas import PlanDay, PlanInput, ScheduledVisit
from samo.modules.transport.routing_schemas import GeoPoint, RoutingMetadata, TravelTimeMatrix


def schedule_order(
    places,
    order,
    matrix: TravelTimeMatrix,
    offset: int,
    earliest,
    latest,
    day,
    required,
    walking_limit,
):
    cursor = earliest
    previous = 0 if offset else None
    distance = 0.0
    visits = []
    for i in order:
        index = i + offset
        seconds = matrix.durations[previous][index] if previous is not None else None
        meters = (
            matrix.distances[previous][index]
            if previous is not None and matrix.distances is not None
            else None
        )
        if previous is not None and seconds is None:
            return None
        if walking_limit is not None and (previous is None or meters is None):
            return None
        distance += meters or 0
        if walking_limit is not None and distance > walking_limit:
            return None
        arrival = cursor + timedelta(seconds=seconds or 0)
        if visits:
            arrival += timedelta(minutes=10)  # Rest/entry buffer, not fabricated road time.
        hours = availability_on(places[i].opening_hours, day)
        if hours.status != "published_open":
            return None
        start = max(arrival, hours.opens_at)
        # Reserve lunch/rest if a visit would consume the 12:00–12:45 window.
        lunch = datetime.combine(day, time(12), LOCAL_TIME)
        if start < lunch + timedelta(minutes=45) and start + timedelta(hours=1) > lunch:
            start = lunch + timedelta(minutes=45)
        end = start + timedelta(hours=1)
        if end > min(hours.closes_at, latest):
            return None
        visits.append(
            ScheduledVisit(
                place_id=places[i].place_id,
                starts_at=start,
                ends_at=end,
                hours_source=hours.source,
                entry_note=hours.entry_note,
                travel_duration_s=seconds,
                travel_distance_m=meters,
                routing_profile=matrix.metadata.profile,
                routing_graph_version=matrix.metadata.graph_version,
                travel_time_status="estimated" if seconds is not None else "unknown",
                preference="required" if places[i].place_id in required else "optional",
            )
        )
        previous, cursor = index, end
    # When an accommodation anchor is known, include the return walk in the daily limit.
    if walking_limit is not None and offset and previous is not None:
        back = matrix.distances[previous][0] if matrix.distances is not None else None
        duration = matrix.durations[previous][0]
        if back is None or duration is None or distance + back > walking_limit:
            return None
        if cursor + timedelta(seconds=duration) > latest:
            return None
    return visits


async def route_days(days: list[PlanDay], cities, plan: PlanInput, routing, variant: int):
    mode = plan.constraints.local_routing_mode
    if mode == "driving" and "taxi" in plan.constraints.excluded_transport_modes:
        return [], ["local_driving_conflicts_with_exclusion"]
    limit = plan.constraints.max_daily_walking_m
    if mode != "walking" and limit is not None:
        return [], ["walking_limit_cannot_be_verified_for_driving"]
    if routing is None or mode not in routing.modes():
        if limit is not None:
            return [], ["walking_limit_requires_routing"]
        return days, ["local_routing_unavailable"]
    required = set(plan.must_visit_place_ids)
    used = set()
    output = []
    warnings = []
    for day_index, day in enumerate(days):
        city = next(city for city in cities if city.city == day.destination_id)
        candidates = city.required + city.activities[variant:] + city.activities[:variant]
        candidates = [
            p
            for p in candidates
            if p.place_id not in used
            and availability_on(p.opening_hours, day.date).status == "published_open"
        ]
        candidates = candidates[:8]
        if not candidates:
            output.append(day.model_copy(update={"activities": [], "scheduled_visits": []}))
            continue
        earliest = datetime.combine(day.date, time(9), LOCAL_TIME)
        latest = datetime.combine(day.date, time(19), LOCAL_TIME)
        if day.date == datetime.now(LOCAL_TIME).date():
            earliest = max(earliest, datetime.now(LOCAL_TIME) + timedelta(minutes=15))
        arrival = day.arrival_transfer
        day_warnings = []
        if arrival:
            if arrival.option is None or arrival.option.data_status == "illustrative":
                return [], ["local_schedule_requires_intercity_arrival"]
            earliest = max(earliest, arrival.option.legs[-1].arrival_at + timedelta(hours=1))
            day_warnings.append("station_to_first_stop_unverified")
        for following in days[day_index + 1 :]:
            transfer = following.arrival_transfer
            if transfer and transfer.option:
                departure = transfer.option.legs[0].departure_at
                if departure.astimezone(LOCAL_TIME).date() == day.date:
                    latest = min(latest, departure - timedelta(hours=1))
                    day_warnings.append("last_stop_to_station_unverified")
        anchor = day.overnight_stay
        if (
            anchor is None
            and day_index
            and days[day_index - 1].destination_id == day.destination_id
        ):
            anchor = days[day_index - 1].overnight_stay
        # Arrival station coordinates are not in TransportLeg; do not invent them.
        anchor_point = anchor.coordinates if anchor and not arrival else None
        if anchor_point is not None:
            day_warnings.append("hotel_origin_assumed_check_in_unverified")
        offset = int(anchor_point is not None)
        locations = ([GeoPoint(**anchor_point.model_dump())] if offset else []) + [
            GeoPoint(**p.coordinates.model_dump()) for p in candidates
        ]
        if len(locations) < 2:
            # Zero diagonal is identity, not an estimated road leg.
            matrix = TravelTimeMatrix(
                locations=locations,
                durations=[[0]],
                metadata=RoutingMetadata(profile=mode, profile_name="not_requested"),
            )
        else:
            try:
                matrix = await routing.get_travel_time_matrix(locations, mode)
            except ApiError as error:
                return [], [error.code]
        if not offset:
            day_warnings.append("first_leg_origin_unknown")
        if limit is not None and not offset:
            return [], ["walking_origin_unknown"]
        max_visits = {"relaxed": 1, "moderate": 2, "fast": 3}[plan.constraints.pace]
        proposed = []
        if len(locations) > 1 and getattr(
            getattr(routing, "settings", None), "osrm_trip_ordering_enabled", False
        ):
            try:
                tour = await routing.optimize_stop_order(locations, mode)
                proposed.append(
                    tuple(i - offset for i in tour.input_indices if i >= offset)[:max_visits]
                )
            except ApiError:
                day_warnings.append("trip_ordering_unavailable_using_matrix_search")
        best = None
        best_score = None
        for count in range(1, min(max_visits, len(candidates)) + 1):
            orders = list(permutations(range(len(candidates)), count))
            if count == max_visits:
                orders = proposed + orders
            for order in orders:
                visits = schedule_order(
                    candidates, order, matrix, offset, earliest, latest, day.date, required, limit
                )
                if visits is None:
                    continue
                score = (
                    -sum(v.place_id in required for v in visits),
                    -len(visits),
                    sum(v.travel_duration_s or 0 for v in visits),
                    visits[-1].ends_at,
                )
                if best_score is None or score < best_score:
                    best_score, best = score, (order, visits)
        if best is None:
            output.append(
                day.model_copy(
                    update={
                        "activities": [],
                        "scheduled_visits": [],
                        "routing_warnings": ["no_feasible_local_schedule"],
                    }
                )
            )
            warnings.append("no_feasible_local_schedule")
            continue
        order, visits = best
        activities = [candidates[i] for i in order]
        used.update(p.place_id for p in activities)
        day_warnings.extend(["lunch_rest_reserved_1200_1245", "meal_cost_unverified"])
        output.append(
            day.model_copy(
                update={
                    "activities": activities,
                    "scheduled_visits": visits,
                    "routing_warnings": day_warnings,
                }
            )
        )
    return output, warnings
