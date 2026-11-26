from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Literal

import httpx
from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker

from samo.core.config import Settings
from samo.core.db import Database, create_database_engine
from samo.core.errors import ApiError, install_error_handlers, problem_responses
from samo.core.guest_rate_limit import GuestRateLimit
from samo.modules.admin.models import AuditLog
from samo.modules.admin.router import router as admin_ops_router
from samo.modules.guests.devices import PushDevice
from samo.modules.guests.devices import router as devices_router
from samo.modules.guests.local_router import router as guest_local_router
from samo.modules.guests.models import GuestSession
from samo.modules.guests.notifications import router as notifications_router
from samo.modules.guests.router import router as guests_router
from samo.modules.guides.admin_router import router as content_admin_router
from samo.modules.guides.media import MediaAsset
from samo.modules.guides.media import router as media_router
from samo.modules.guides.models import ContentCreation, ContentRevision, Guide
from samo.modules.guides.router import router as guides_router
from samo.modules.language.history import AssistantConversation
from samo.modules.language.history import router as history_router
from samo.modules.language.provider import LanguageProvider
from samo.modules.language.router import router as language_router
from samo.modules.partners.models import (
    Partner,
    PartnerAnalytics,
    PartnerInvoice,
    PartnerOffer,
    PartnerStaff,
    PartnerSubscription,
    PartnerVenue,
    PaymentWebhookDelivery,
)
from samo.modules.partners.router import router as partner_router
from samo.modules.partners.webhook import router as payment_webhook_router
from samo.modules.phrasebook.router import router as phrasebook_router
from samo.modules.places.imports import PlaceImport
from samo.modules.places.imports import router as imports_router
from samo.modules.places.local_router import router as place_local_router
from samo.modules.places.models import Place, RecommendationEvent, SavedPlace
from samo.modules.places.photos import PlacePhoto
from samo.modules.places.photos import router as photos_router
from samo.modules.places.recommendation_events import router as recommendation_events_router
from samo.modules.places.recommendations import router as recommendations_router
from samo.modules.places.router import router as places_router
from samo.modules.prices.models import ProductPrice, ProductPriceInquiry, ProductPriceReport
from samo.modules.prices.router import router as prices_router
from samo.modules.planning.models import PlanRequest
from samo.modules.planning.router import router as planning_router
from samo.modules.platform.editorial_catalog import Experience, Station
from samo.modules.platform.editorial_catalog import router as catalog_router
from samo.modules.platform.router import router as platform_router
from samo.modules.stays.models import StayListing
from samo.modules.stays.nearby import router as stays_nearby_router
from samo.modules.stays.router import router as stays_router
from samo.modules.transport.directions import OSRMDirections
from samo.modules.transport.intercity import IntercityDirectory
from samo.modules.transport.models import TransportDisruption
from samo.modules.transport.router import router as transport_router
from samo.modules.trips.local_router import router as trip_local_router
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
                async with httpx.AsyncClient(timeout=15, trust_env=False) as language_http:
                    app.state.language_provider = LanguageProvider(language_http, settings)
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
    app.state.guest_rate_limit = GuestRateLimit(settings.guest_requests_per_minute)
    install_error_handlers(app)

    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    api = APIRouter(prefix="/api/v1", responses=problem_responses(422, 500))
    api.include_router(platform_router)
    api.include_router(catalog_router)
    api.include_router(imports_router)
    api.include_router(guests_router)
    api.include_router(phrasebook_router)
    api.include_router(places_router)
    api.include_router(prices_router)
    api.include_router(photos_router)
    api.include_router(transport_router)
    api.include_router(stays_nearby_router)
    api.include_router(stays_router)
    api.include_router(planning_router)
    api.include_router(trips_router)
    api.include_router(recommendations_router)
    api.include_router(recommendation_events_router)
    api.include_router(guides_router)
    api.include_router(content_admin_router)
    api.include_router(language_router)
    api.include_router(history_router)
    api.include_router(devices_router)
    api.include_router(media_router)
    api.include_router(guest_local_router)
    api.include_router(notifications_router)
    api.include_router(place_local_router)
    api.include_router(trip_local_router)
    api.include_router(partner_router)
    api.include_router(admin_ops_router)
    app.include_router(api)
    app.include_router(payment_webhook_router)

    @app.get("/health/live", tags=["operations"])
    async def liveness() -> Health:
        return Health()

    @app.get("/health/ready", tags=["operations"], responses=problem_responses(503))
    async def readiness(db: Database) -> Health:
        try:
            await db.execute(select(GuestSession.id).limit(0))
            await db.execute(select(AssistantConversation.id).limit(0))
            await db.execute(select(PushDevice.id).limit(0))
            await db.execute(select(MediaAsset.id).limit(0))
            await db.execute(select(Place.id).limit(0))
            await db.execute(select(ProductPrice.id).limit(0))
            await db.execute(select(ProductPriceInquiry.id).limit(0))
            await db.execute(select(ProductPriceReport.id).limit(0))
            await db.execute(select(PlacePhoto.id).limit(0))
            await db.execute(select(PlaceImport.id).limit(0))
            await db.execute(select(Station.id).limit(0))
            await db.execute(select(Experience.id).limit(0))
            await db.execute(select(SavedPlace.place_id).limit(0))
            await db.execute(select(StayListing.id).limit(0))
            await db.execute(select(PlanRequest.kind).limit(0))
            await db.execute(select(Trip.id, Trip.title, Trip.note).limit(0))
            await db.execute(select(TripStop.status, TripStop.scheduled_visit).limit(0))
            await db.execute(select(TripBudget.trip_id).limit(0))
            await db.execute(select(TripReplanApplication.replan_id).limit(0))
            await db.execute(select(Guide.id).limit(0))
            await db.execute(select(ContentCreation.resource_id).limit(0))
            await db.execute(select(ContentRevision.resource_id).limit(0))
            await db.execute(select(RecommendationEvent.id).limit(0))
            await db.execute(select(Partner.id).limit(0))
            await db.execute(select(PartnerStaff.id).limit(0))
            await db.execute(select(PartnerVenue.id).limit(0))
            await db.execute(select(PartnerOffer.id).limit(0))
            await db.execute(select(PartnerSubscription.id).limit(0))
            await db.execute(select(PartnerInvoice.id).limit(0))
            await db.execute(select(PartnerAnalytics.id).limit(0))
            await db.execute(select(AuditLog.id).limit(0))
            await db.execute(select(PaymentWebhookDelivery.id).limit(0))
            await db.execute(select(TransportDisruption.id).limit(0))
        except SQLAlchemyError:
            raise ApiError(503, "database_unavailable", "The database is unavailable.") from None
        return Health()

    return app


app = create_app()
