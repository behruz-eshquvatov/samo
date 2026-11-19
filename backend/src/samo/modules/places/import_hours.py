import argparse
import asyncio
from pathlib import Path
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.config import Settings
from samo.core.db import create_database_engine
from samo.modules.places.models import Place
from samo.modules.places.schemas import OpeningHours


class HoursUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    place_id: UUID
    opening_hours: OpeningHours


async def import_hours(settings: Settings, updates: list[HoursUpdate]) -> None:
    by_id = {item.place_id: item.opening_hours for item in updates}
    if len(by_id) != len(updates):
        raise ValueError("The import contains duplicate place IDs.")
    engine = create_database_engine(settings.database_url)
    try:
        async with AsyncSession(engine) as db, db.begin():
            statement = (
                select(Place).where(Place.id.in_(by_id)).order_by(Place.id).with_for_update()
            )
            places = (await db.scalars(statement)).all()
            if len(places) != len(by_id):
                raise ValueError("The import contains unknown place IDs.")
            for place in places:
                hours = by_id[place.id]
                if hours.source.data_status not in {"published_hours", "verified"}:
                    raise ValueError(
                        "The import requires published or verified opening-hour sources."
                    )
                if place.opening_hours is not None:
                    previous = OpeningHours.model_validate(place.opening_hours)
                    if hours.source.checked_on < previous.source.checked_on:
                        raise ValueError("An update predates the stored opening-hours review.")
                place.opening_hours = hours.model_dump(mode="json")
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Import reviewed opening hours for catalog places."
    )
    parser.add_argument("file", type=Path)
    args = parser.parse_args()
    adapter = TypeAdapter(Annotated[list[HoursUpdate], Field(min_length=1, max_length=1000)])
    try:
        updates = adapter.validate_json(args.file.read_bytes())
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            runner.run(import_hours(Settings(), updates))
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    print(f"Imported reviewed hours for {len(updates)} places.")


if __name__ == "__main__":
    main()
