import asyncio
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from test_trips import guest_credentials

from samo.core.config import Settings
from samo.main import create_app

ADMIN_TOKEN = "test-admin-secret-token"
ADMIN_HASH = sha256(ADMIN_TOKEN.encode()).hexdigest()
PARTNER_TOKEN = "partner-secret-token-123"
PARTNER_HASH = sha256(PARTNER_TOKEN.encode()).hexdigest()


@contextmanager
def p2_client(database_url: str):
    settings = Settings(
        database_url=database_url,
        admin_token_hashes={"admin-1": ADMIN_HASH},
        webhook_signing_secret=None,
    )
    with TestClient(
        create_app(settings), backend_options={"loop_factory": asyncio.SelectorEventLoop}
    ) as client:
        yield client


def test_partner_lifecycle_and_isolation(database_url):
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)

    partner_id = uuid4()
    staff_id = uuid4()
    partner_2_id = uuid4()
    staff_2_id = uuid4()

    with psycopg.connect(dsn) as conn:
        place_id = conn.execute("SELECT id FROM places LIMIT 1").fetchone()[0]
        conn.execute(
            """
            INSERT INTO partners (id, name, status, contact_email)
            VALUES (%s, 'Silk Road Dining', 'active', 'owner@silkroad.uz'),
                   (%s, 'Other Partner', 'active', 'other@partner.uz')
            """,
            (partner_id, partner_2_id),
        )
        conn.execute(
            """
            INSERT INTO partner_staff (id, partner_id, email, name, role, token_hash, is_active)
            VALUES (%s, %s, 'owner@silkroad.uz', 'Alisher', 'owner', %s, true),
                   (%s, %s, 'staff@other.uz', 'Bobur', 'staff', %s, true)
            """,
            (staff_id, partner_id, PARTNER_HASH, staff_2_id, partner_2_id, "otherhash"),
        )
        venue_id = uuid4()
        venue_2_id = uuid4()
        conn.execute(
            """
            INSERT INTO partner_venues (id, partner_id, place_id, verification_status)
            VALUES (%s, %s, %s, 'verified'),
                   (%s, %s, %s, 'verified')
            """,
            (venue_id, partner_id, place_id, venue_2_id, partner_2_id, place_id),
        )
        conn.commit()

    partner_headers = {"Authorization": f"Bearer {PARTNER_TOKEN}"}

    with p2_client(database_url) as client:
        # 1. Partner me
        me_resp = client.get("/api/v1/partner/me", headers=partner_headers)
        assert me_resp.status_code == 200, me_resp.text
        me_data = me_resp.json()
        assert me_data["partner"]["name"] == "Silk Road Dining"
        assert me_data["staff"]["name"] == "Alisher"

        # Unauthorized
        assert client.get("/api/v1/partner/me").status_code == 401
        assert (
            client.get(
                "/api/v1/partner/me", headers={"Authorization": "Bearer wrong-token"}
            ).status_code
            == 401
        )

        # 2. Venues list
        venues_resp = client.get("/api/v1/partner/venues", headers=partner_headers)
        assert venues_resp.status_code == 200
        venues = venues_resp.json()
        assert len(venues) == 1
        assert venues[0]["id"] == str(venue_id)

        # 3. Venue detail
        venue_detail_resp = client.get(
            f"/api/v1/partner/venues/{venue_id}", headers=partner_headers
        )
        assert venue_detail_resp.status_code == 200

        # 4. Cross-partner isolation (prevent IDOR)
        assert (
            client.get(
                f"/api/v1/partner/venues/{venue_2_id}", headers=partner_headers
            ).status_code
            == 404
        )

        # 5. Propose venue changes
        patch_resp = client.patch(
            f"/api/v1/partner/venues/{venue_id}",
            headers=partner_headers,
            json={
                "proposed_name": "Silk Road Dining Palace",
                "proposed_description": "Finest national cuisine in Tashkent.",
                "notes": "Updated summer terrace details.",
            },
        )
        assert patch_resp.status_code == 200
        assert patch_resp.json()["verification_status"] == "pending"
        assert patch_resp.json()["proposed_changes"]["proposed_name"] == "Silk Road Dining Palace"

        # 6. Offer management
        now = datetime.now(UTC)
        create_offer_resp = client.post(
            f"/api/v1/partner/venues/{venue_id}/offers",
            headers=partner_headers,
            json={
                "title": "15% off Lunch Plov",
                "description": "Valid on traditional Tashkent plov sets.",
                "discount_percent": 15,
                "promo_code": "PLOV15",
                "terms": "Dine-in only, 12:00 to 15:00.",
                "valid_from": now.isoformat(),
                "valid_through": (now + timedelta(days=30)).isoformat(),
                "is_sponsored": True,
                "sponsorship_disclosure": "Sponsored local promotion",
            },
        )
        assert create_offer_resp.status_code == 201, create_offer_resp.text
        offer = create_offer_resp.json()
        offer_id = offer["id"]
        assert offer["status"] == "pending_review"
        assert offer["discount_percent"] == 15

        # List offers
        offers_list_resp = client.get(
            f"/api/v1/partner/venues/{venue_id}/offers", headers=partner_headers
        )
        assert offers_list_resp.status_code == 200
        assert len(offers_list_resp.json()) == 1

        # Edit offer to active
        edit_offer_resp = client.patch(
            f"/api/v1/partner/offers/{offer_id}",
            headers=partner_headers,
            json={"status": "active"},
        )
        assert edit_offer_resp.status_code == 200
        assert edit_offer_resp.json()["status"] == "active"

        # Public place offers
        public_offers_resp = client.get(f"/api/v1/places/{place_id}/offers")
        assert public_offers_resp.status_code == 200
        public_offers = public_offers_resp.json()
        assert len(public_offers) == 1
        assert public_offers[0]["title"] == "15% off Lunch Plov"
        assert public_offers[0]["is_sponsored"] is True

        # 7. Menu upsert
        menu_resp = client.put(
            f"/api/v1/partner/venues/{venue_id}/menu",
            headers=partner_headers,
            json={"dishes": {"wedding_plov": {"price": "45000", "currency": "UZS"}}},
        )
        assert menu_resp.status_code == 200

        get_menu_resp = client.get(
            f"/api/v1/partner/venues/{venue_id}/menu", headers=partner_headers
        )
        assert get_menu_resp.status_code == 200
        assert "wedding_plov" in get_menu_resp.json()["menu"]["dishes"]

        # 8. Analytics
        with psycopg.connect(dsn) as conn:
            conn.execute(
                """
                INSERT INTO partner_analytics
                (id, venue_id, date, impressions, referrals, conversions)
                VALUES (%s, %s, CURRENT_DATE, 120, 25, 4)
                """,
                (uuid4(), venue_id),
            )
            conn.commit()

        analytics_resp = client.get(
            f"/api/v1/partner/venues/{venue_id}/analytics", headers=partner_headers
        )
        assert analytics_resp.status_code == 200
        analytics = analytics_resp.json()
        assert analytics["total_impressions"] == 120
        assert analytics["total_referrals"] == 25
        assert analytics["total_conversions"] == 4

        # 9. Subscriptions and checkouts
        sub_resp = client.get(
            f"/api/v1/partner/venues/{venue_id}/subscription", headers=partner_headers
        )
        assert sub_resp.status_code == 200
        assert sub_resp.json()["plan"] == "standard"

        checkout_resp = client.post(
            f"/api/v1/partner/venues/{venue_id}/subscription-checkouts",
            headers=partner_headers,
            json={
                "plan": "premium",
                "success_url": "https://partner.samo.travel/success",
                "cancel_url": "https://partner.samo.travel/cancel",
            },
        )
        assert checkout_resp.status_code == 201
        assert "checkout.samo.travel" in checkout_resp.json()["checkout_url"]

        # 10. Billing invoices and portal session
        with psycopg.connect(dsn) as conn:
            conn.execute(
                """
                INSERT INTO partner_invoices
                (id, partner_id, invoice_number, amount, currency, status)
                VALUES (%s, %s, 'INV-2026-001', 49.00, 'USD', 'paid')
                """,
                (uuid4(), partner_id),
            )
            conn.commit()

        invoices_resp = client.get("/api/v1/partner/billing/invoices", headers=partner_headers)
        assert invoices_resp.status_code == 200
        assert len(invoices_resp.json()) == 1
        assert invoices_resp.json()[0]["invoice_number"] == "INV-2026-001"

        portal_resp = client.post(
            "/api/v1/partner/billing/portal-sessions", headers=partner_headers
        )
        assert portal_resp.status_code == 201
        assert "billing.samo.travel" in portal_resp.json()["portal_url"]

        # 11. Delete offer
        del_offer_resp = client.delete(
            f"/api/v1/partner/offers/{offer_id}", headers=partner_headers
        )
        assert del_offer_resp.status_code == 204


def test_admin_p2_operations_and_moderation(database_url):
    admin_headers = {"Authorization": f"Bearer {ADMIN_TOKEN}"}
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)

    partner_id = uuid4()
    with psycopg.connect(dsn) as conn:
        conn.execute(
            """
            INSERT INTO partners (id, name, status, contact_email)
            VALUES (%s, 'Pending Hotel Group', 'pending', 'hotel@group.uz')
            """,
            (partner_id,),
        )
        conn.commit()

    with p2_client(database_url) as client:
        # 1. Admin overview
        overview_resp = client.get("/api/v1/admin/overview", headers=admin_headers)
        assert overview_resp.status_code == 200, overview_resp.text
        overview = overview_resp.json()
        assert overview["partners_total"] >= 1
        assert overview["places_count"] >= 1

        # 2. List partners
        partners_resp = client.get("/api/v1/admin/partners", headers=admin_headers)
        assert partners_resp.status_code == 200
        assert any(p["id"] == str(partner_id) for p in partners_resp.json())

        # 3. Moderate partner (approve/activate)
        patch_resp = client.patch(
            f"/api/v1/admin/partners/{partner_id}",
            headers=admin_headers,
            json={"status": "active", "reason": "Verified business documents."},
        )
        assert patch_resp.status_code == 200
        assert patch_resp.json()["status"] == "active"

        # 4. Check audit log
        audit_resp = client.get("/api/v1/admin/audit-logs", headers=admin_headers)
        assert audit_resp.status_code == 200
        assert any(
            entry["action"] == "partner_active" and entry["target_id"] == str(partner_id)
            for entry in audit_resp.json()
        )

        # 5. Usage metrics
        usage_resp = client.get("/api/v1/admin/usage", headers=admin_headers)
        assert usage_resp.status_code == 200

        # 6. Review queue
        queue_resp = client.get("/api/v1/admin/content-review-queue", headers=admin_headers)
        assert queue_resp.status_code == 200

        # 7. Translation feedback queue
        owner = guest_credentials(client)
        client.post(
            "/api/v1/translations/feedback",
            headers=owner,
            json={
                "source_language": "ru",
                "target_language": "uz",
                "correction": "Toshkent markazi",
            },
        )
        feedback_resp = client.get(
            "/api/v1/admin/translation-feedback", headers=admin_headers
        )
        assert feedback_resp.status_code == 200
        assert any(item["correction"] == "Toshkent markazi" for item in feedback_resp.json())


def test_stays_and_transport_p2_endpoints(database_url):
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)

    with psycopg.connect(dsn) as conn:
        stay_id = conn.execute("SELECT id FROM stay_listings LIMIT 1").fetchone()[0]
        disruption_id = uuid4()
        now = datetime.now(UTC)
        conn.execute(
            """
            INSERT INTO transport_disruptions
            (id, operator, service_number, mode, severity, summary, description, valid_from, source)
            VALUES (%s, 'Uzbekistan Railways', '762F', 'train', 'warning',
                    'Afrosiyob minor delay', 'Track maintenance.', %s, '{"provider":"railways"}')
            """,
            (disruption_id, now),
        )
        conn.commit()

    with p2_client(database_url) as client:
        owner = guest_credentials(client)
        # Stays offers & availability
        assert client.get(f"/api/v1/stays/{stay_id}/offers", headers=owner).status_code == 200
        avail_resp = client.get(
            f"/api/v1/stays/{stay_id}/availability",
            headers=owner,
            params={"check_in": "2026-12-01", "check_out": "2026-12-05"},
        )
        assert avail_resp.status_code == 200
        assert avail_resp.json()["data_status"] == "unknown"

        # Transport disruptions
        disruptions_resp = client.get("/api/v1/transport/disruptions", headers=owner)
        assert disruptions_resp.status_code == 200
        disruptions = disruptions_resp.json()
        assert len(disruptions) >= 1
        assert disruptions[0]["service_number"] == "762F"


def test_payment_webhook(database_url):
    delivery_id = f"evt_{uuid4().hex[:12]}"

    payload = {
        "event_type": "invoice.paid",
        "delivery_id": delivery_id,
        "data": {"amount_paid": 4900, "currency": "usd"},
    }

    with p2_client(database_url) as client:
        # First delivery
        resp1 = client.post("/webhooks/v1/payments/stripe", json=payload)
        assert resp1.status_code == 200
        assert resp1.json()["status"] == "processed"

        # Duplicate delivery (idempotency)
        resp2 = client.post("/webhooks/v1/payments/stripe", json=payload)
        assert resp2.status_code == 200
        assert resp2.json()["status"] == "already_processed"
