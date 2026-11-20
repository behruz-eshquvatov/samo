from dataclasses import dataclass, field, replace
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from secrets import token_urlsafe
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.guests.schemas import Money
from samo.modules.places.hours import LOCAL_TIME, availability_on
from samo.modules.places.schemas import PlaceFilters, PlaceSummary
from samo.modules.places.service import browse_places, place_details
from samo.modules.planning.schemas import (
    BudgetEstimate,
    PlanDay,
    PlanInput,
    PlanOption,
    PlanOptions,
    PlanTransfer,
    ScheduledVisit,
)
from samo.modules.stays.schemas import StaySearch, StaySummary
from samo.modules.stays.service import search_stays
from samo.modules.transport.rail import TransportProvider
from samo.modules.transport.schemas import TransportOption, TransportSearch

PACE_LIMIT = {"relaxed": 1, "moderate": 2, "fast": 3}
ALL_TRANSPORT_MODES = {"train", "bus", "flight", "taxi"}
VISIT_DURATION = timedelta(minutes=60)
ARRIVAL_BUFFER = timedelta(minutes=60)


@dataclass(frozen=True)
class CityCandidates:
    city: UUID
    first_day: date
    days: int
    incoming_from: UUID | None
    required: list[PlaceSummary]
    activities: list[PlaceSummary]
    stays: list[StaySummary]
    transfers: list[TransportOption] = field(default_factory=list)


async def load_required_places(db: AsyncSession, plan: PlanInput) -> list[PlaceSummary] | None:
    required = []
    for place_id in plan.must_visit_place_ids:
        try:
            place = await place_details(db, place_id, "en")
        except ApiError as error:
            if error.status_code != 404:
                raise
            return None
        if (
            place.destination_id not in plan.city_ids
            or place.category in plan.constraints.excluded_place_categories
        ):
            return None
        required.append(place)
    return required


async def load_transfers(
    transport: TransportProvider, plan: PlanInput, origin: UUID, city: UUID, day: date
) -> list[TransportOption]:
    result = await transport.search(
        TransportSearch(origin_id=origin, destination_id=city, date=day, limit=100)
    )
    now = datetime.now(LOCAL_TIME)
    return [
        option
        for option in result.items
        if option.mode not in plan.constraints.excluded_transport_modes
        and option.legs[0].origin_id == origin
        and option.legs[-1].destination_id == city
        and option.legs[0].departure_at.astimezone(LOCAL_TIME).date() == day
        and day
        <= option.legs[-1].arrival_at.astimezone(LOCAL_TIME).date()
        <= day + timedelta(days=1)
        and option.legs[0].departure_at >= now
        and valid_connections(option)
    ]


def valid_connections(option: TransportOption) -> bool:
    return all(leg.departure_at < leg.arrival_at for leg in option.legs) and all(
        first.destination_id == second.origin_id
        and first.arrival_at + ARRIVAL_BUFFER <= second.departure_at
        for first, second in zip(option.legs, option.legs[1:], strict=False)
    )


async def load_cities(
    db: AsyncSession, plan: PlanInput, required: list[PlaceSummary]
) -> list[CityCandidates]:
    city_days, extra_days = divmod(plan.days, len(plan.city_ids))
    first_day = plan.start_date
    ceiling = plan.constraints.lodging_price_ceiling
    cities = []
    origin = None
    for index, city_id in enumerate(plan.city_ids):
        days = city_days + int(index < extra_days)
        places = await browse_places(db, PlaceFilters(destination_id=city_id, limit=100))
        activities = [
            place
            for place in places.items
            if place.place_id not in plan.must_visit_place_ids
            and place.category not in plan.constraints.excluded_place_categories
        ]
        activities.sort(
            key=lambda place: place.category not in plan.constraints.preferred_place_categories
        )
        stays = await search_stays(
            db,
            StaySearch(
                destination_id=city_id,
                nights=1,
                max_total_price=ceiling.amount if ceiling else None,
                currency=ceiling.currency if ceiling else None,
            ),
        )
        cities.append(
            CityCandidates(
                city=city_id,
                first_day=first_day,
                days=days,
                incoming_from=origin,
                required=[place for place in required if place.destination_id == city_id],
                activities=activities,
                stays=stays.items,
            )
        )
        if index + 1 < len(plan.city_ids):
            first_day += timedelta(days=days)
        origin = city_id
    return cities


def build_days(plan: PlanInput, cities: list[CityCandidates], variant: int) -> list[PlanDay]:
    pace = PACE_LIMIT[plan.constraints.pace]
    days = []
    for city in cities:
        offset = variant % len(city.activities) if city.activities else 0
        candidates = city.required + city.activities[offset:] + city.activities[:offset]
        stays = city.stays
        if variant == 0:
            stays = sorted(
                stays,
                key=lambda item: (
                    item.nightly_estimate is None
                    or item.nightly_estimate.price.currency != plan.budget.currency,
                    item.nightly_estimate.price.amount
                    if item.nightly_estimate
                    and item.nightly_estimate.price.currency == plan.budget.currency
                    else Decimal(0),
                ),
            )
        elif variant == 2:
            stays = sorted(stays, key=lambda item: (-len(item.amenities), item.coordinates is None))
        stay = stays[min(variant, len(stays) - 1) if variant == 1 else 0] if stays else None
        transfer = None
        if city.incoming_from is not None:
            alternatives = sorted(
                city.transfers,
                key=lambda option: (
                    option.mode not in plan.constraints.preferred_transport_modes,
                    option.fare is None if variant == 0 else False,
                    option.fare.amount if variant == 0 and option.fare else Decimal(0),
                    option.duration_minutes if variant == 2 else 0,
                    option.legs[-1].arrival_at,
                ),
            )
            confirmed = [
                option
                for option in alternatives
                if option.option_id in plan.confirmed_transport_option_ids
            ]
            if confirmed:
                alternatives = confirmed
            transport = (
                alternatives[min(variant, len(alternatives) - 1) if variant == 1 else 0]
                if alternatives
                else None
            )
            transfer = PlanTransfer(
                origin_id=city.incoming_from, destination_id=city.city, option=transport
            )
        for day in range(city.days):
            current = city.first_day + timedelta(days=day)
            arrival = transfer if day == 0 else None
            activities, visits = assign_visits(current, candidates, plan, arrival, pace)
            used = {place.place_id for place in activities}
            candidates = [place for place in candidates if place.place_id not in used]
            days.append(
                PlanDay(
                    date=current,
                    destination_id=city.city,
                    activities=activities,
                    overnight_stay=stay if current < plan.end_date else None,
                    arrival_transfer=arrival,
                    scheduled_visits=visits,
                )
            )
    for index in range(1, len(days)):
        arrival = days[index].arrival_transfer
        if arrival and arrival.option:
            departure = arrival.option.legs[0].departure_at.astimezone(LOCAL_TIME)
            previous = days[index - 1]
            if departure.date() == previous.date:
                visits = [
                    visit
                    for visit in previous.scheduled_visits
                    if visit.ends_at + ARRIVAL_BUFFER <= departure
                ]
                ids = {visit.place_id for visit in visits}
                days[index - 1] = previous.model_copy(
                    update={
                        "overnight_stay": None,
                        "scheduled_visits": visits,
                        "activities": [
                            place for place in previous.activities if place.place_id in ids
                        ],
                    }
                )
    return days


def assign_visits(
    day: date,
    candidates: list[PlaceSummary],
    plan: PlanInput,
    arrival: PlanTransfer | None,
    limit: int,
) -> tuple[list[PlaceSummary], list[ScheduledVisit]]:
    earliest = datetime.combine(day, time(9), LOCAL_TIME)
    transfer_confirmed = arrival is None
    if arrival is not None and arrival.option is not None:
        if arrival.option.data_status != "illustrative":
            earliest = max(earliest, arrival.option.legs[-1].arrival_at + ARRIVAL_BUFFER)
            transfer_confirmed = True
    today = datetime.now(LOCAL_TIME).date()
    if day == today:
        earliest = max(earliest, datetime.now(LOCAL_TIME) + timedelta(minutes=15))

    required = set(plan.must_visit_place_ids)
    options = [(place, availability_on(place.opening_hours, day)) for place in candidates]
    options.sort(
        key=lambda entry: (entry[0].place_id not in required, entry[1].status != "published_open")
    )
    activities = []
    visits = []
    for place, hours in options:
        if hours.status == "published_closed":
            continue
        if hours.status == "published_open" and transfer_confirmed and day >= today:
            assert hours.opens_at is not None and hours.closes_at is not None
            assert hours.source is not None
            # One timed visit per day until local routing between visits is checked.
            starts = max(earliest, hours.opens_at)
            ends = starts + VISIT_DURATION
            if visits or ends > hours.closes_at:
                continue
            visits.append(
                ScheduledVisit(
                    place_id=place.place_id,
                    starts_at=starts,
                    ends_at=ends,
                    hours_source=hours.source,
                    entry_note=hours.entry_note,
                )
            )
        activities.append(place)
        if len(activities) == limit:
            break
    return activities, visits


async def schedule_transfers(
    transport: TransportProvider, plan: PlanInput, cities: list[CityCandidates]
) -> None:
    for index, city in enumerate(cities):
        if city.incoming_from is None:
            continue
        transfers = await transfer_candidates(
            transport, plan, city.incoming_from, city.city, city.first_day
        )
        if not transfers and len(cities) == 2:
            first = cities[0]
            minimum = PACE_LIMIT[plan.constraints.pace]
            splits = sorted(range(1, plan.days), key=lambda count: abs(count - first.days))
            for count in splits:
                if count == first.days or len(first.required) > count * minimum:
                    continue
                if len(city.required) > (plan.days - count) * minimum:
                    continue
                travel_date = plan.start_date + timedelta(days=count)
                options = await transfer_candidates(
                    transport, plan, first.city, city.city, travel_date
                )
                if options:
                    cities[0] = replace(first, days=count)
                    city = replace(city, first_day=travel_date, days=plan.days - count)
                    transfers = options
                    break
        cities[index] = replace(city, transfers=transfers)


async def transfer_candidates(
    transport: TransportProvider, plan: PlanInput, origin: UUID, city: UUID, arrival: date
) -> list[TransportOption]:
    same_day = await load_transfers(transport, plan, origin, city, arrival)
    options = [
        option
        for option in same_day
        if option.legs[-1].arrival_at.astimezone(LOCAL_TIME).date() == arrival
    ]
    if not options or plan.confirmed_transport_option_ids:
        overnight = await load_transfers(transport, plan, origin, city, arrival - timedelta(days=1))
        options.extend(
            option
            for option in overnight
            if option.legs[-1].arrival_at.astimezone(LOCAL_TIME).date() == arrival
            and option.data_status != "illustrative"
        )
    return options


def estimate_budget(
    plan: PlanInput, days: list[PlanDay]
) -> tuple[BudgetEstimate | None, list[str]]:
    amounts = []
    unknown_lodging = 0
    unknown_transfers = 0
    unknown_activities = 0
    overnight_dates = {
        day.arrival_transfer.option.legs[0].departure_at.astimezone(LOCAL_TIME).date()
        for day in days
        if day.arrival_transfer
        and day.arrival_transfer.option
        and day.arrival_transfer.option.legs[0].departure_at.astimezone(LOCAL_TIME).date()
        < day.date
    }
    warnings = [
        "local_routes_unverified",
        "activity_costs_unverified",
        "budget_total_unverified",
    ]
    if plan.constraints.max_daily_walking_m is not None:
        warnings.append("walking_limit_unverified")
    if any(len(day.scheduled_visits) < len(day.activities) for day in days):
        warnings.append("some_visits_are_untimed")
    for day in days:
        for place in day.activities:
            if place.price_range is None or place.price_range.currency != plan.budget.currency:
                unknown_activities += 1
            else:
                amounts.append(place.price_range.max_amount)
        if day.date < plan.end_date and day.date not in overnight_dates:
            estimate = day.overnight_stay.nightly_estimate if day.overnight_stay else None
            if estimate is None or estimate.price.currency != plan.budget.currency:
                unknown_lodging += 1
            else:
                amounts.append(estimate.price.amount)
        if day.arrival_transfer is not None:
            option = day.arrival_transfer.option
            if option is None:
                warnings.append("intercity_transport_unverified")
            elif option.data_status == "illustrative":
                warnings.append("illustrative_intercity_transport")
            elif option.data_status == "recurring_schedule":
                warnings.append("recurring_schedule_check_operator_for_date")
            else:
                warnings.append("published_transfer_availability_unverified")
            if (
                option is None
                or option.data_status == "illustrative"
                or option.fare is None
                or option.fare.currency != plan.budget.currency
            ):
                unknown_transfers += 1
            else:
                amounts.append(option.fare.amount)

    subtotal = sum(amounts, Decimal(0))
    if subtotal > plan.budget.amount:
        return None, ["estimated_cost_exceeds_budget"]
    if plan.constraints.hard_budget_limit and (
        unknown_lodging
        or unknown_transfers
        or unknown_activities
        or any(day.activities for day in days)
    ):
        return None, ["hard_budget_unverifiable"]
    if plan.days > 1:
        warnings.append("room_availability_unverified")
    if any(
        day.date < plan.end_date and day.date not in overnight_dates and day.overnight_stay is None
        for day in days
    ):
        warnings.append("no_eligible_overnight_stay")
    return BudgetEstimate(
        requested=plan.budget,
        estimated_subtotal=Money(amount=subtotal, currency=plan.budget.currency)
        if amounts
        else None,
        unknown_lodging_nights=unknown_lodging,
        unknown_intercity_legs=unknown_transfers,
        unknown_activity_costs=unknown_activities,
    ), list(dict.fromkeys(warnings))


def option_signature(days: list[PlanDay]) -> tuple:
    return tuple(
        (
            tuple(sorted(place.place_id for place in day.activities)),
            day.overnight_stay.stay_id if day.overnight_stay else None,
            day.arrival_transfer.option.option_id
            if day.arrival_transfer and day.arrival_transfer.option
            else None,
        )
        for day in days
    )


async def generate_options(
    db: AsyncSession,
    transport: TransportProvider,
    request_id: UUID,
    plan: PlanInput,
    *,
    release_transaction: bool = True,
    directions=None,
) -> PlanOptions:
    if len(plan.city_ids) > 1 and ALL_TRANSPORT_MODES <= set(
        plan.constraints.excluded_transport_modes
    ):
        return PlanOptions(
            request_id=request_id, items=[], warnings=["all_intercity_modes_excluded"]
        )
    required = await load_required_places(db, plan)
    if required is None:
        return PlanOptions(request_id=request_id, items=[], warnings=["required_place_ineligible"])
    cities = await load_cities(db, plan, required)
    # Only typed snapshots survive beyond the catalog read transaction.
    if release_transaction:
        await db.rollback()
    await schedule_transfers(transport, plan, cities)
    if any(len(city.required) > city.days * PACE_LIMIT[plan.constraints.pace] for city in cities):
        return PlanOptions(
            request_id=request_id, items=[], warnings=["required_places_exceed_daily_pace"]
        )

    options = []
    warnings = []
    seen = set()
    for variant in range(3):
        days = build_days(plan, cities, variant)
        from samo.modules.planning.local_routing import route_days

        days, routing_warnings = await route_days(days, cities, plan, directions, variant)
        warnings.extend(routing_warnings)
        if not days:
            continue
        transport_ids = {
            day.arrival_transfer.option.option_id
            for day in days
            if day.arrival_transfer
            and day.arrival_transfer.option
            and day.arrival_transfer.option.data_status != "illustrative"
        }
        if set(plan.confirmed_transport_option_ids) - transport_ids:
            warnings.append("confirmed_transport_does_not_fit")
            continue
        if plan.constraints.require_verified_connections and any(
            day.arrival_transfer
            and (
                day.arrival_transfer.option is None
                or day.arrival_transfer.option.data_status == "illustrative"
            )
            for day in days
        ):
            warnings.append("no_verified_intercity_connection")
            continue
        included = {place.place_id for day in days for place in day.activities}
        if set(plan.must_visit_place_ids) - included:
            warnings.append("required_places_do_not_fit_opening_hours")
            continue
        signature = option_signature(days)
        if signature in seen:
            continue
        seen.add(signature)
        if all(not day.activities and day.overnight_stay is None for day in days):
            warnings.append("no_catalog_candidates")
            continue
        budget, option_warnings = estimate_budget(plan, days)
        option_warnings.extend(routing_warnings)
        option_warnings.extend(w for day in days for w in day.routing_warnings)
        if budget is None:
            warnings.extend(option_warnings)
            continue
        options.append(
            PlanOption(
                option_id=uuid4(),
                preview_token=token_urlsafe(32),
                generated_at=datetime.now(UTC),
                days=days,
                budget=budget,
                warnings=option_warnings,
            )
        )
        if len(options) == plan.option_count:
            break
    if options and len(options) < plan.option_count:
        warnings.append("fewer_distinct_options")
    return PlanOptions(request_id=request_id, items=options, warnings=list(dict.fromkeys(warnings)))
