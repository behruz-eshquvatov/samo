from uuid import UUID

from samo.core.config import Settings
from samo.modules.transport.rail import ScheduledTransportDirectory, UzbekistanRailwayDirectory
from samo.modules.transport.schemas import (
    Corridor,
    OperatorLink,
    TransportOption,
    TransportResults,
    TransportSearch,
)
from samo.modules.transport.timetable import load_timetable, load_weekly_timetable


class IntercityDirectory:
    def __init__(self, settings: Settings) -> None:
        self.directories: list[ScheduledTransportDirectory] = [
            UzbekistanRailwayDirectory.from_settings(settings)
        ]
        if settings.bus_weekly_timetable_path is not None:
            self.directories.append(
                ScheduledTransportDirectory(
                    demo_enabled=False,
                    mode="bus",
                    operator=OperatorLink(
                        operator="Tashkent Bus Station", url="https://avtovokzal.uz/schedule"
                    ),
                    weekly=load_weekly_timetable(settings.bus_weekly_timetable_path),
                )
            )
        if settings.flight_timetable_path is not None:
            self.directories.append(
                ScheduledTransportDirectory(
                    demo_enabled=False,
                    mode="flight",
                    operator=OperatorLink(
                        operator="Samarkand International Airport",
                        url="https://samarkandairport.com/en/seasonal-schedule/",
                    ),
                    timetable=load_timetable(settings.flight_timetable_path),
                )
            )

    def corridors(self) -> list[Corridor]:
        return [corridor for directory in self.directories for corridor in directory.corridors()]

    async def search(self, query: TransportSearch) -> TransportResults:
        matches = [
            directory
            for directory in self.directories
            if query.mode is None or query.mode == directory.mode
        ]
        if not matches:
            return TransportResults(
                status="unavailable", items=[], warnings=["transport_mode_or_corridor_unsupported"]
            )
        results = [await directory.search(query) for directory in matches]
        if len(results) == 1:
            return results[0]
        items = sorted(
            (item for result in results for item in result.items),
            key=lambda item: item.legs[0].departure_at,
        )[: query.limit]
        if items:
            status = (
                "illustrative"
                if all(item.data_status == "illustrative" for item in items)
                else "ok"
            )
        else:
            status = (
                "no_results"
                if any(result.status == "no_results" for result in results)
                else "unavailable"
            )
        relevant = [result for result in results if result.items] if items else results
        return TransportResults(
            status=status,
            items=items,
            warnings=list(
                dict.fromkeys(warning for result in relevant for warning in result.warnings)
            ),
            operator_links=[link for result in results for link in result.operator_links],
        )

    async def get_option(self, option_id: UUID) -> TransportOption | None:
        for directory in self.directories:
            option = await directory.get_option(option_id)
            if option is not None:
                return option
        return None
