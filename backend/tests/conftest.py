import asyncio
import os
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from samo.core.config import Settings
from samo.main import create_app


@pytest.fixture(scope="session", autouse=True)
def isolate_local_settings():
    with pytest.MonkeyPatch.context() as patch:
        patch.setitem(Settings.model_config, "env_file", None)
        for name in (
            "SAMO_RAIL_TIMETABLE_PATH",
            "SAMO_RAIL_WEEKLY_TIMETABLE_PATH",
            "SAMO_BUS_WEEKLY_TIMETABLE_PATH",
            "SAMO_FLIGHT_TIMETABLE_PATH",
        ):
            patch.delenv(name, raising=False)
        yield


def create_client(settings=None):
    return TestClient(
        create_app(settings), backend_options={"loop_factory": asyncio.SelectorEventLoop}
    )


@pytest.fixture(scope="session")
def api_client():
    return create_client


@pytest.fixture(scope="session")
def database_url():
    url = os.environ.get("SAMO_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set SAMO_TEST_DATABASE_URL to a dedicated PostgreSQL/PostGIS test database.")
    dsn = url.replace("postgresql+psycopg://", "postgresql://", 1)
    tables = (
        "guest_sessions",
        "assistant_conversations",
        "push_devices",
        "media_assets",
        "place_photos",
        "place_imports",
        "product_prices",
        "product_price_inquiries",
        "product_price_reports",
        "transport_stations",
        "experiences",
        "places",
        "saved_places",
        "guides",
        "content_creations",
        "content_revisions",
        "recommendation_events",
        "guest_feedback",
        "trip_stop_removals",
        "stay_listings",
        "plan_requests",
        "trips",
        "trip_budgets",
        "trip_expenses",
        "trip_expense_creations",
        "trip_replan_applications",
        "trip_days",
        "trip_stops",
        "partners",
        "partner_staff",
        "partner_venues",
        "partner_offers",
        "partner_subscriptions",
        "partner_invoices",
        "partner_analytics",
        "audit_logs",
        "payment_webhook_deliveries",
        "transport_disruptions",
        "alembic_version",
    )
    with psycopg.connect(dsn) as connection:
        for table in tables:
            assert connection.execute("SELECT to_regclass(%s)", (table,)).fetchone() == (None,)

    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("SAMO_DATABASE_URL", url)
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        with create_client(Settings(database_url=url)) as client:
            assert client.get("/health/live").status_code == 200
            assert client.get("/health/ready").status_code == 503
        command.upgrade(config, "head")
        try:
            command.check(config)
            yield url
        finally:
            command.downgrade(config, "base")
            with psycopg.connect(dsn) as connection:
                connection.execute("DROP TABLE alembic_version")


@pytest.fixture
def client(database_url):
    settings = Settings(
        database_url=database_url,
        transport_demo_enabled=False,
        rail_timetable_path=None,
        osrm_walking_url=None,
        osrm_driving_url=None,
    )
    with create_client(settings) as api:
        yield api
