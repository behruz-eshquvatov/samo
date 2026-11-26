from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient

from samo.modules.prices.models import ProductPrice
from samo.modules.prices.service import (
    DEFAULT_CSV_PATH,
    compute_community_stats,
    parse_product_prices_csv,
)


def test_parse_product_prices_csv_loads_rows():
    rows = parse_product_prices_csv(DEFAULT_CSV_PATH)
    assert len(rows) > 1000
    adras = next((row for row in rows if "adras fabric" in row["normalized_name"]), None)
    assert adras is not None
    assert adras["price_usd"] == Decimal("15.00")


def test_compute_community_stats_filters_outliers_and_computes_medians():
    reports = [
        SimpleNamespace(paid_price_usd=Decimal("12.00"), quoted_price_usd=Decimal("20.00")),
        SimpleNamespace(paid_price_usd=Decimal("14.00"), quoted_price_usd=Decimal("22.00")),
        SimpleNamespace(paid_price_usd=Decimal("16.00"), quoted_price_usd=Decimal("24.00")),
        # Extreme outlier (>10x baseline of 15.00) should be trimmed
        SimpleNamespace(paid_price_usd=Decimal("500.00"), quoted_price_usd=Decimal("800.00")),
    ]
    stats = compute_community_stats(reports, baseline_usd=Decimal("15.00"), usd_to_uzs=12_500)
    assert stats is not None
    assert stats.report_count == 4
    assert stats.median_paid_usd == Decimal("14.00")
    assert stats.approx_median_paid_uzs == 175000
    assert stats.min_paid_usd == Decimal("12.00")
    assert stats.max_paid_usd == Decimal("16.00")
    assert stats.median_quoted_usd == Decimal("22.00")
    assert stats.approx_median_quoted_uzs == 275000


def test_prices_search_and_tourist_feedback_flow(api_client, database_url):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import Session

    product_id = uuid4()
    engine = create_engine(database_url)
    with Session(engine) as session:
        session.add(
            ProductPrice(
                id=product_id,
                name="Adras fabric, per metre (workshop)",
                normalized_name="adras fabric, per metre (workshop)",
                price_usd=Decimal("15.00"),
            )
        )
        session.commit()
    engine.dispose()

    with api_client() as client:  # type: TestClient
        guest_resp = client.post("/api/v1/guests/sessions", json={"language": "en"})
        assert guest_resp.status_code == 201
        headers = {"Authorization": f"Bearer {guest_resp.json()['token']}"}

        inq_resp = client.post(
            "/api/v1/prices/inquiries",
            json={
                "query_text": "adras fabric",
                "product_id": str(product_id),
                "city": "Samarkand",
            },
            headers=headers,
        )
        assert inq_resp.status_code == 201
        inquiry_id = inq_resp.json()["inquiry_id"]

        pending = client.get("/api/v1/prices/inquiries/pending", headers=headers)
        assert pending.status_code == 200
        assert len(pending.json()["items"]) == 1

        report_resp = client.post(
            "/api/v1/prices/reports",
            json={
                "inquiry_id": inquiry_id,
                "product_name": "Adras fabric, per metre (workshop)",
                "quoted_price": "250000",
                "paid_price": "175000",
                "currency": "UZS",
                "city": "Samarkand",
                "venue_type": "bazaar",
                "bought": True,
            },
            headers=headers,
        )
        assert report_resp.status_code == 201
        assert Decimal(str(report_resp.json()["paid_price_usd"])) == Decimal("14.00")

        pending_after = client.get("/api/v1/prices/inquiries/pending", headers=headers)
        assert pending_after.status_code == 200
        assert pending_after.json()["items"] == []

        search_resp = client.get("/api/v1/prices/search", params={"q": "adras"})
        assert search_resp.status_code == 200
        item = search_resp.json()["items"][0]
        assert item["community"]["report_count"] == 1
        assert Decimal(str(item["community"]["median_paid_usd"])) == Decimal("14.00")
        assert Decimal(str(item["community"]["median_quoted_usd"])) == Decimal("20.00")
