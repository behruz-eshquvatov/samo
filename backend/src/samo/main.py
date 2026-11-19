from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Literal

import httpx
from fastapi import APIRouter, FastAPI
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from samo.core.config import Settings
from samo.core.db import Database, create_database_engine
from samo.core.errors import ApiError, install_error_handlers, problem_responses
from samo.modules.guests.models import GuestSession
from samo.modules.guests.router import router as guests_router
from samo.modules.phrasebook.router import router as phrasebook_router
from samo.modules.places.models import Place, SavedPlace
from samo.modules.places.router import router as places_router
from samo.modules.planning.models import PlanRequest
from samo.modules.planning.router import router as planning_router
from samo.modules.platform.router import router as platform_router
from samo.modules.stays.models import StayListing
from samo.modules.stays.router import router as stays_router
from samo.modules.transport.directions import OSRMDirections
from samo.modules.transport.intercity import IntercityDirectory
from samo.modules.transport.router import router as transport_router
from samo.modules.trips.models import Trip, TripBudget, TripReplanApplication, TripStop
from samo.modules.trips.router import router as trips_router


class Health(BaseModel):
    status: Literal["ok"] = "ok"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_database_engine(settings.database_url)
        app.state.sessions = async_sessionmaker(engine, expire_on_commit=False)
        app.state.transport_provider = IntercityDirectory(settings)
        try:
            async with httpx.AsyncClient(timeout=5, trust_env=False) as routing_http:
                app.state.directions_provider = OSRMDirections(routing_http, settings)
                yield
        finally:
            await engine.dispose()

    app = FastAPI(
        title="Samo API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
    )
    app.state.settings = settings
    install_error_handlers(app)

    api = APIRouter(prefix="/api/v1", responses=problem_responses(422, 500))
    api.include_router(platform_router)
    api.include_router(guests_router)
    api.include_router(phrasebook_router)
    api.include_router(places_router)
    api.include_router(transport_router)
    api.include_router(stays_router)
    api.include_router(planning_router)
    api.include_router(trips_router)
    app.include_router(api)

    @app.get("/health/live", tags=["operations"])
    async def liveness() -> Health:
        return Health()

    @app.get("/health/ready", tags=["operations"], responses=problem_responses(503))
    async def readiness(db: Database) -> Health:
        try:
            await db.execute(select(GuestSession.id).limit(0))
            await db.execute(select(Place.id).limit(0))
            await db.execute(select(SavedPlace.place_id).limit(0))
            await db.execute(select(StayListing.id).limit(0))
            await db.execute(select(PlanRequest.kind).limit(0))
            await db.execute(select(Trip.id, Trip.title, Trip.note).limit(0))
            await db.execute(select(TripStop.status, TripStop.scheduled_visit).limit(0))
            await db.execute(select(TripBudget.trip_id).limit(0))
            await db.execute(select(TripReplanApplication.replan_id).limit(0))
        except SQLAlchemyError:
            raise ApiError(503, "database_unavailable", "The database is unavailable.") from None
        return Health()

    return app


app = create_app()
