from datetime import date, datetime, time, timedelta
from functools import lru_cache
from typing import Protocol
from uuid import NAMESPACE_URL, UUID, uuid5

from samo.modules.transport.schemas import (
    Corridor,
    OperatorLink,
    TransportLeg,
    TransportOption,
    TransportResults,
    TransportSearch,
)
from samo.modules.transport.timetable import LOCAL_TIME as TASHKENT_TIME
from samo.modules.transport.timetable import RAIL_CITIES, Timetable

DEMO_DAYS = 30
RAILWAY = OperatorLink(operator="Uzbekistan Railways", url="https://eticket.railway.uz/en/")


class TransportProvider(Protocol):
    def corridors(self) -> list[Corridor]: ...

    async def search(self, query: TransportSearch) -> TransportResults: ...

    async def get_option(self, option_id: UUID) -> TransportOption | None: ...


class UzbekistanRailwayDirectory:
    def __init__(self, *, demo_enabled: bool, timetable: Timetable | None = None) -> None:
        self.demo_enabled = demo_enabled
        self.timetable = timetable
        self.published = timetable.options() if timetable is not None else {}

    def corridors(self) -> list[Corridor]:
        today = datetime.now(TASHKENT_TIME).date()
        status = "operator_link"
        if self.timetable is not None and self.timetable.covers(today):
            status = "published_schedule"
        elif self.timetable is None and self.demo_enabled:
            status = "illustrative"
        return [
            Corridor(
                destination_ids=RAIL_CITIES,
                mode="train",
                data_status=status,
                operator_link=RAILWAY,
            )
        ]

    async def search(self, query: TransportSearch) -> TransportResults:
        if query.mode not in {None, "train"} or (query.origin_id, query.destination_id) not in (
            RAIL_CITIES,
            RAIL_CITIES[::-1],
        ):
            return TransportResults(
                status="unavailable", items=[], warnings=["transport_mode_or_corridor_unsupported"]
            )
        if self.timetable is not None:
            if not self.timetable.covers(query.date):
                return TransportResults(
                    status="unavailable",
                    items=[],
                    warnings=["timetable_outside_reviewed_dates"],
                    operator_links=[RAILWAY],
                )
            items = [
                option
                for option in self.published.values()
                if option.service_date == query.date and option.legs[0].origin_id == query.origin_id
            ]
            return TransportResults(
                status="ok" if items else "no_results",
                items=items[: query.limit],
                operator_links=[RAILWAY],
                warnings=["published_schedule_check_operator_for_changes"],
            )
        if not self.demo_enabled:
            return TransportResults(
                status="unavailable",
                items=[],
                warnings=["live_timetable_unavailable"],
                operator_links=[RAILWAY],
            )

        today = datetime.now(TASHKENT_TIME).date()
        if not 0 <= (query.date - today).days < DEMO_DAYS:
            return TransportResults(
                status="no_results",
                items=[],
                warnings=["outside_demo_date_range"],
                operator_links=[RAILWAY],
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
            operator_links=[RAILWAY],
        )

    async def get_option(self, option_id: UUID) -> TransportOption | None:
        if self.timetable is not None:
            option = self.published.get(option_id)
            if option is not None and self.timetable.covers(option.service_date):
                return option
            return None
        if self.demo_enabled:
            today = datetime.now(TASHKENT_TIME).date()
            return demo_options(today).get(option_id)
        return None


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
