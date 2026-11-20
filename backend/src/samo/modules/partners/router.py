from uuid import UUID

from fastapi import APIRouter, Response

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.partners.auth import AuthenticatedPartner
from samo.modules.partners.schemas import (
    CheckoutSessionCreate,
    CheckoutSessionResponse,
    InvoiceDetail,
    PartnerMe,
    PartnerOfferCreate,
    PartnerOfferDetail,
    PartnerOfferUpdate,
    PartnerVenueDetail,
    PartnerVenueSummary,
    PortalSessionResponse,
    SubscriptionDetail,
    VenueAnalytics,
    VenueMenuUpsert,
    VenueProposeChanges,
)
from samo.modules.partners.service import (
    create_portal_session,
    create_subscription_checkout,
    create_venue_offer,
    delete_offer,
    get_partner_me,
    get_partner_venue,
    get_venue_analytics,
    get_venue_menu,
    get_venue_subscription,
    list_invoices,
    list_partner_venues,
    list_venue_offers,
    propose_venue_changes,
    update_offer,
    upsert_venue_menu,
)

router = APIRouter(prefix="/partner", tags=["partner"])
ERRORS = problem_responses(401, 403, 404)


@router.get("/me", responses=ERRORS)
async def me(db: Database, partner: AuthenticatedPartner) -> PartnerMe:
    return await get_partner_me(db, partner.partner_id, partner.staff_id)


@router.get("/venues", responses=ERRORS)
async def venues(db: Database, partner: AuthenticatedPartner) -> list[PartnerVenueSummary]:
    return await list_partner_venues(db, partner.partner_id)


@router.get("/venues/{venue_id}", responses=ERRORS)
async def venue_detail(
    venue_id: UUID, db: Database, partner: AuthenticatedPartner
) -> PartnerVenueDetail:
    return await get_partner_venue(db, partner.partner_id, venue_id)


@router.patch("/venues/{venue_id}", responses=ERRORS)
async def venue_propose_changes(
    venue_id: UUID,
    payload: VenueProposeChanges,
    db: Database,
    partner: AuthenticatedPartner,
) -> PartnerVenueDetail:
    return await propose_venue_changes(db, partner.partner_id, venue_id, payload)


@router.get("/venues/{venue_id}/offers", responses=ERRORS)
async def venue_offers(
    venue_id: UUID, db: Database, partner: AuthenticatedPartner
) -> list[PartnerOfferDetail]:
    return await list_venue_offers(db, partner.partner_id, venue_id)


@router.post("/venues/{venue_id}/offers", status_code=201, responses=ERRORS)
async def venue_create_offer(
    venue_id: UUID,
    payload: PartnerOfferCreate,
    db: Database,
    partner: AuthenticatedPartner,
) -> PartnerOfferDetail:
    return await create_venue_offer(db, partner.partner_id, venue_id, payload)


@router.patch("/offers/{offer_id}", responses=ERRORS)
async def edit_offer(
    offer_id: UUID,
    payload: PartnerOfferUpdate,
    db: Database,
    partner: AuthenticatedPartner,
) -> PartnerOfferDetail:
    return await update_offer(db, partner.partner_id, offer_id, payload)


@router.delete("/offers/{offer_id}", status_code=204, responses=ERRORS)
async def remove_offer(
    offer_id: UUID, db: Database, partner: AuthenticatedPartner
) -> Response:
    await delete_offer(db, partner.partner_id, offer_id)
    return Response(status_code=204)


@router.get("/venues/{venue_id}/menu", responses=ERRORS)
async def venue_menu(
    venue_id: UUID, db: Database, partner: AuthenticatedPartner
) -> dict:
    return await get_venue_menu(db, partner.partner_id, venue_id)


@router.put("/venues/{venue_id}/menu", responses=ERRORS)
async def venue_update_menu(
    venue_id: UUID,
    payload: VenueMenuUpsert,
    db: Database,
    partner: AuthenticatedPartner,
) -> dict:
    return await upsert_venue_menu(db, partner.partner_id, venue_id, payload)


@router.get("/venues/{venue_id}/analytics", responses=ERRORS)
async def venue_analytics(
    venue_id: UUID, db: Database, partner: AuthenticatedPartner
) -> VenueAnalytics:
    return await get_venue_analytics(db, partner.partner_id, venue_id)


@router.get("/venues/{venue_id}/subscription", responses=ERRORS)
async def venue_subscription(
    venue_id: UUID, db: Database, partner: AuthenticatedPartner
) -> SubscriptionDetail:
    return await get_venue_subscription(db, partner.partner_id, venue_id)


@router.post("/venues/{venue_id}/subscription-checkouts", status_code=201, responses=ERRORS)
async def venue_checkout(
    venue_id: UUID,
    payload: CheckoutSessionCreate,
    db: Database,
    partner: AuthenticatedPartner,
) -> CheckoutSessionResponse:
    return await create_subscription_checkout(db, partner.partner_id, venue_id, payload)


@router.get("/billing/invoices", responses=ERRORS)
async def billing_invoices(
    db: Database, partner: AuthenticatedPartner
) -> list[InvoiceDetail]:
    return await list_invoices(db, partner.partner_id)


@router.post("/billing/portal-sessions", status_code=201, responses=ERRORS)
async def billing_portal_session(
    db: Database, partner: AuthenticatedPartner
) -> PortalSessionResponse:
    return await create_portal_session(db, partner.partner_id)
