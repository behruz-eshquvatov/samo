from datetime import date, datetime, time, timedelta
from functools import lru_cache
from typing import Protocol
from uuid import NAMESPACE_URL, UUID, uuid5

from samo.core.config import Settings
from samo.modules.transport.schemas import (
    Corridor,
    OperatorLink,
    TransportLeg,
    TransportMode,
    TransportOption,
    TransportResults,
    TransportSearch,
)
from samo.modules.transport.timetable import LOCAL_TIME as TASHKENT_TIME
from samo.modules.transport.timetable import (
    RAIL_CITIES,
    Timetable,
    WeeklyTimetable,
    load_timetable,
    load_weekly_timetable,
)

DEMO_DAYS = 30
RAILWAY = OperatorLink(operator="Uzbekistan Railways", url="https://eticket.railway.uz/en/")


class TransportProvider(Protocol):
    def corridors(self) -> list[Corridor]: ...

    async def search(self, query: TransportSearch) -> TransportResults: ...

    async def get_option(self, option_id: UUID) -> TransportOption | None: ...


class ScheduledTransportDirectory:
    def __init__(
        self,
        *,
        demo_enabled: bool,
        timetable: Timetable | None = None,
        weekly: WeeklyTimetable | None = None,
        mode: TransportMode = "train",
        operator: OperatorLink = RAILWAY,
    ) -> None:
        self.demo_enabled = demo_enabled
        self.timetable = timetable
        self.weekly = weekly
        self.mode = mode
        self.operator = operator
        self.published = timetable.options(mode=mode) if timetable is not None else {}
        self.sourced_directions = {
            (row.origin_id, row.destination_id)
            for rows in (
                timetable.departures if timetable else [],
                weekly.services if weekly else [],
            )
            for row in rows
        }

    def corridors(self) -> list[Corridor]:
        status = "operator_link"
        if self.timetable is not None and self.timetable.is_current():
            status = "published_schedule"
        elif self.weekly is not None and self.weekly.is_current():
            status = "recurring_schedule"
        elif self.timetable is None and self.weekly is None and self.demo_enabled:
            status = "illustrative"
        return [
            Corridor(
                destination_ids=RAIL_CITIES,
                mode=self.mode,
                data_status=status,
                operator_link=self.operator,
            )
        ]

    async def search(self, query: TransportSearch) -> TransportResults:
        direction = (query.origin_id, query.destination_id)
        if query.mode not in {None, self.mode} or direction not in (
            RAIL_CITIES,
            RAIL_CITIES[::-1],
        ):
            return TransportResults(
                status="unavailable", items=[], warnings=["transport_mode_or_corridor_unsupported"]
            )
        if self.mode != "train" and direction not in self.sourced_directions:
            return TransportResults(
                status="unavailable",
                items=[],
                warnings=["timetable_direction_unverified"],
                operator_links=[self.operator],
            )
        options = None
        if self.timetable is not None and self.timetable.covers(query.date):
            options = self.published.values()
            warning = "published_schedule_check_operator_for_changes"
        elif self.weekly is not None and self.weekly.covers(query.date):
            options = self.weekly.options_on(query.date, mode=self.mode)
            warning = "recurring_schedule_check_operator_for_date"
        if options is not None:
            items = [
                option
                for option in options
                if option.service_date == query.date and option.legs[0].origin_id == query.origin_id
            ]
            return TransportResults(
                status="ok" if items else "no_results",
                items=items[: query.limit],
                operator_links=[self.operator],
                warnings=[warning],
            )
        if self.timetable is not None or self.weekly is not None:
            return TransportResults(
                status="unavailable",
                items=[],
                warnings=["timetable_outside_reviewed_dates"],
                operator_links=[self.operator],
            )
        if not self.demo_enabled:
            return TransportResults(
                status="unavailable",
                items=[],
                warnings=["live_timetable_unavailable"],
                operator_links=[self.operator],
            )

        today = datetime.now(TASHKENT_TIME).date()
        if not 0 <= (query.date - today).days < DEMO_DAYS:
            return TransportResults(
                status="no_results",
                items=[],
                warnings=["outside_demo_date_range"],
                operator_links=[self.operator],
            )
        items = [
            option
            for option in demo_options(today).values()
            if option.service_date == query.date and option.legs[0].origin_id == query.origin_id
        ]
        return TransportResults(
            status="illustrative",
            items=items[: query.limit],
            warnings=["illustrative_timetable"],
            operator_links=[self.operator],
        )

    async def get_option(self, option_id: UUID) -> TransportOption | None:
        if self.timetable is not None:
            option = self.published.get(option_id)
            if option is not None and self.timetable.covers(option.service_date):
                return option
        if (
            self.weekly is not None
            and option_id.version == 8
            and 1 <= option_id.time_low <= date.max.toordinal()
        ):
            travel_date = date.fromordinal(option_id.time_low)
            if self.weekly.covers(travel_date) and (
                self.timetable is None or not self.timetable.covers(travel_date)
            ):
                return next(
                    (
                        option
                        for option in self.weekly.options_on(travel_date, mode=self.mode)
                        if option.option_id == option_id
                    ),
                    None,
                )
        if self.timetable is not None or self.weekly is not None:
            return None
        if self.demo_enabled:
            today = datetime.now(TASHKENT_TIME).date()
            return demo_options(today).get(option_id)
        return None


class UzbekistanRailwayDirectory(ScheduledTransportDirectory):
    @classmethod
    def from_settings(cls, settings: Settings) -> "UzbekistanRailwayDirectory":
        return cls(
            demo_enabled=settings.transport_demo_enabled,
            timetable=load_timetable(settings.rail_timetable_path),
            weekly=load_weekly_timetable(settings.rail_weekly_timetable_path),
        )


@lru_cache(maxsize=1)
def demo_options(today: date) -> dict[UUID, TransportOption]:
    options = {}
    for offset in range(DEMO_DAYS):
        service_date = today + timedelta(days=offset)
        for origin_id, destination_id in (RAIL_CITIES, RAIL_CITIES[::-1]):
            for hour in (9, 15):
                option_id = uuid5(
                    NAMESPACE_URL,
                    f"samo/demo/train/{origin_id}/{destination_id}/{service_date}/{hour}",
                )
                departure = datetime.combine(service_date, time(hour), TASHKENT_TIME)
                duration = timedelta(minutes=135)
                options[option_id] = TransportOption(
                    option_id=option_id,
                    mode="train",
                    service_name="Example rail service",
                    service_date=service_date,
                    legs=[
                        TransportLeg(
                            origin_id=origin_id,
                            destination_id=destination_id,
                            departure_at=departure,
                            arrival_at=departure + duration,
                        )
                    ],
                    duration_minutes=135,
                    source="samo_development_fixture",
                    data_status="illustrative",
                )
    return options
