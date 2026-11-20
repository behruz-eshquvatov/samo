from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import select

from samo.core.db import Database
from samo.core.errors import ApiError
from samo.modules.partners.models import (
    Partner,
    PartnerAnalytics,
    PartnerInvoice,
    PartnerOffer,
    PartnerStaff,
    PartnerSubscription,
    PartnerVenue,
)
from samo.modules.partners.schemas import (
    CheckoutSessionCreate,
    CheckoutSessionResponse,
    DailyAnalytics,
    InvoiceDetail,
    PartnerMe,
    PartnerOfferCreate,
    PartnerOfferDetail,
    PartnerOfferUpdate,
    PartnerProfile,
    PartnerStaffInfo,
    PartnerVenueDetail,
    PartnerVenueSummary,
    PortalSessionResponse,
    SubscriptionDetail,
    VenueAnalytics,
    VenueMenuUpsert,
    VenueProposeChanges,
)
from samo.modules.places.models import Place


async def get_partner_me(db: Database, partner_id: UUID, staff_id: UUID) -> PartnerMe:
    partner = await db.get(Partner, partner_id)
    staff = await db.get(PartnerStaff, staff_id)
    if partner is None or staff is None:
        raise ApiError(404, "partner_not_found", "Partner identity not found.")
    return PartnerMe(
        staff=PartnerStaffInfo(
            id=staff.id,
            partner_id=staff.partner_id,
            email=staff.email,
            name=staff.name,
            role=staff.role,
        ),
        partner=PartnerProfile(
            id=partner.id,
            name=partner.name,
            status=partner.status,
            contact_email=partner.contact_email,
            created_at=partner.created_at,
        ),
    )


async def list_partner_venues(db: Database, partner_id: UUID) -> list[PartnerVenueSummary]:
    query = (
        select(PartnerVenue, Place)
        .join(Place, Place.id == PartnerVenue.place_id)
        .where(PartnerVenue.partner_id == partner_id)
        .order_by(PartnerVenue.created_at.desc())
    )
    rows = (await db.execute(query)).all()
    results = []
    for venue, place in rows:
        results.append(
            PartnerVenueSummary(
                id=venue.id,
                partner_id=venue.partner_id,
                place_id=venue.place_id,
                name=place.names.get("en") or next(iter(place.names.values()), "Venue"),
                destination_id=place.destination_id,
                category=place.category,
                verification_status=venue.verification_status,
                created_at=venue.created_at,
            )
        )
    return results


async def get_partner_venue(db: Database, partner_id: UUID, venue_id: UUID) -> PartnerVenueDetail:
    query = (
        select(PartnerVenue, Place)
        .join(Place, Place.id == PartnerVenue.place_id)
        .where(PartnerVenue.id == venue_id, PartnerVenue.partner_id == partner_id)
    )
    row = (await db.execute(query)).first()
    if row is None:
        raise ApiError(404, "venue_not_found", "Partner venue not found.")
    venue, place = row
    return PartnerVenueDetail(
        id=venue.id,
        partner_id=venue.partner_id,
        place_id=venue.place_id,
        name=place.names.get("en") or next(iter(place.names.values()), "Venue"),
        description=place.descriptions.get("en"),
        address=None,
        verification_status=venue.verification_status,
        proposed_changes=venue.proposed_changes,
        menu=venue.menu,
        created_at=venue.created_at,
    )


async def propose_venue_changes(
    db: Database, partner_id: UUID, venue_id: UUID, payload: VenueProposeChanges
) -> PartnerVenueDetail:
    query = (
        select(PartnerVenue, Place)
        .join(Place, Place.id == PartnerVenue.place_id)
        .where(PartnerVenue.id == venue_id, PartnerVenue.partner_id == partner_id)
    )
    row = (await db.execute(query)).first()
    if row is None:
        raise ApiError(404, "venue_not_found", "Partner venue not found.")
    venue, place = row
    venue.proposed_changes = payload.model_dump(exclude_none=True)
    venue.verification_status = "pending"
    await db.commit()
    return await get_partner_venue(db, partner_id, venue_id)


async def list_venue_offers(
    db: Database, partner_id: UUID, venue_id: UUID
) -> list[PartnerOfferDetail]:
    venue = (
        await db.execute(
            select(PartnerVenue).where(
                PartnerVenue.id == venue_id, PartnerVenue.partner_id == partner_id
            )
        )
    ).scalar_one_or_none()
    if venue is None:
        raise ApiError(404, "venue_not_found", "Partner venue not found.")

    query = (
        select(PartnerOffer)
        .where(PartnerOffer.venue_id == venue_id)
        .order_by(PartnerOffer.created_at.desc())
    )
    offers = (await db.execute(query)).scalars().all()
    return [
        PartnerOfferDetail(
            id=offer.id,
            venue_id=offer.venue_id,
            title=offer.title,
            description=offer.description,
            discount_percent=offer.discount_percent,
            promo_code=offer.promo_code,
            terms=offer.terms,
            valid_from=offer.valid_from,
            valid_through=offer.valid_through,
            status=offer.status,
            is_sponsored=offer.is_sponsored,
            sponsorship_disclosure=offer.sponsorship_disclosure,
            created_at=offer.created_at,
        )
        for offer in offers
    ]


async def create_venue_offer(
    db: Database, partner_id: UUID, venue_id: UUID, payload: PartnerOfferCreate
) -> PartnerOfferDetail:
    venue = (
        await db.execute(
            select(PartnerVenue).where(
                PartnerVenue.id == venue_id, PartnerVenue.partner_id == partner_id
            )
        )
    ).scalar_one_or_none()
    if venue is None:
        raise ApiError(404, "venue_not_found", "Partner venue not found.")

    offer = PartnerOffer(
        id=uuid4(),
        venue_id=venue_id,
        title=payload.title,
        description=payload.description,
        discount_percent=payload.discount_percent,
        promo_code=payload.promo_code,
        terms=payload.terms,
        valid_from=payload.valid_from,
        valid_through=payload.valid_through,
        status="pending_review",
        is_sponsored=payload.is_sponsored,
        sponsorship_disclosure=payload.sponsorship_disclosure,
    )
    db.add(offer)
    await db.commit()
    await db.refresh(offer)
    return PartnerOfferDetail(
        id=offer.id,
        venue_id=offer.venue_id,
        title=offer.title,
        description=offer.description,
        discount_percent=offer.discount_percent,
        promo_code=offer.promo_code,
        terms=offer.terms,
        valid_from=offer.valid_from,
        valid_through=offer.valid_through,
        status=offer.status,
        is_sponsored=offer.is_sponsored,
        sponsorship_disclosure=offer.sponsorship_disclosure,
        created_at=offer.created_at,
    )


async def update_offer(
    db: Database, partner_id: UUID, offer_id: UUID, payload: PartnerOfferUpdate
) -> PartnerOfferDetail:
    query = (
        select(PartnerOffer, PartnerVenue)
        .join(PartnerVenue, PartnerVenue.id == PartnerOffer.venue_id)
        .where(PartnerOffer.id == offer_id, PartnerVenue.partner_id == partner_id)
    )
    row = (await db.execute(query)).first()
    if row is None:
        raise ApiError(404, "offer_not_found", "Partner offer not found.")
    offer, _venue = row
    for field, value in payload.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(offer, field, value)
    await db.commit()
    await db.refresh(offer)
    return PartnerOfferDetail(
        id=offer.id,
        venue_id=offer.venue_id,
        title=offer.title,
        description=offer.description,
        discount_percent=offer.discount_percent,
        promo_code=offer.promo_code,
        terms=offer.terms,
        valid_from=offer.valid_from,
        valid_through=offer.valid_through,
        status=offer.status,
        is_sponsored=offer.is_sponsored,
        sponsorship_disclosure=offer.sponsorship_disclosure,
        created_at=offer.created_at,
    )


async def delete_offer(db: Database, partner_id: UUID, offer_id: UUID) -> None:
    query = (
        select(PartnerOffer, PartnerVenue)
        .join(PartnerVenue, PartnerVenue.id == PartnerOffer.venue_id)
        .where(PartnerOffer.id == offer_id, PartnerVenue.partner_id == partner_id)
    )
    row = (await db.execute(query)).first()
    if row is None:
        raise ApiError(404, "offer_not_found", "Partner offer not found.")
    offer, _venue = row
    await db.delete(offer)
    await db.commit()


async def get_venue_menu(db: Database, partner_id: UUID, venue_id: UUID) -> dict:
    venue = (
        await db.execute(
            select(PartnerVenue).where(
                PartnerVenue.id == venue_id, PartnerVenue.partner_id == partner_id
            )
        )
    ).scalar_one_or_none()
    if venue is None:
        raise ApiError(404, "venue_not_found", "Partner venue not found.")
    return {"venue_id": venue_id, "menu": venue.menu or {}, "status": "published"}


async def upsert_venue_menu(
    db: Database, partner_id: UUID, venue_id: UUID, payload: VenueMenuUpsert
) -> dict:
    venue = (
        await db.execute(
            select(PartnerVenue).where(
                PartnerVenue.id == venue_id, PartnerVenue.partner_id == partner_id
            )
        )
    ).scalar_one_or_none()
    if venue is None:
        raise ApiError(404, "venue_not_found", "Partner venue not found.")
    venue.menu = payload.model_dump()
    await db.commit()
    return {"venue_id": venue_id, "menu": venue.menu, "status": "updated"}


async def get_venue_analytics(db: Database, partner_id: UUID, venue_id: UUID) -> VenueAnalytics:
    venue = (
        await db.execute(
            select(PartnerVenue).where(
                PartnerVenue.id == venue_id, PartnerVenue.partner_id == partner_id
            )
        )
    ).scalar_one_or_none()
    if venue is None:
        raise ApiError(404, "venue_not_found", "Partner venue not found.")

    query = (
        select(PartnerAnalytics)
        .where(PartnerAnalytics.venue_id == venue_id)
        .order_by(PartnerAnalytics.date.asc())
    )
    records = (await db.execute(query)).scalars().all()
    daily = [
        DailyAnalytics(
            date=item.date,
            impressions=item.impressions,
            referrals=item.referrals,
            conversions=item.conversions,
        )
        for item in records
    ]
    total_impressions = sum(d.impressions for d in daily)
    total_referrals = sum(d.referrals for d in daily)
    total_conversions = sum(d.conversions for d in daily)
    return VenueAnalytics(
        venue_id=venue_id,
        total_impressions=total_impressions,
        total_referrals=total_referrals,
        total_conversions=total_conversions,
        daily=daily,
    )


async def get_venue_subscription(
    db: Database, partner_id: UUID, venue_id: UUID
) -> SubscriptionDetail:
    venue = (
        await db.execute(
            select(PartnerVenue).where(
                PartnerVenue.id == venue_id, PartnerVenue.partner_id == partner_id
            )
        )
    ).scalar_one_or_none()
    if venue is None:
        raise ApiError(404, "venue_not_found", "Partner venue not found.")

    sub = (
        await db.execute(
            select(PartnerSubscription).where(
                PartnerSubscription.venue_id == venue_id,
                PartnerSubscription.partner_id == partner_id,
            )
        )
    ).scalar_one_or_none()
    if sub is None:
        now = datetime.now(UTC)
        sub = PartnerSubscription(
            id=uuid4(),
            partner_id=partner_id,
            venue_id=venue_id,
            plan="standard",
            status="active",
            current_period_start=now,
            current_period_end=now + timedelta(days=30),
            cancel_at_period_end=False,
        )
        db.add(sub)
        await db.commit()
        await db.refresh(sub)

    return SubscriptionDetail(
        id=sub.id,
        partner_id=sub.partner_id,
        venue_id=sub.venue_id,
        plan=sub.plan,
        status=sub.status,
        current_period_start=sub.current_period_start,
        current_period_end=sub.current_period_end,
        cancel_at_period_end=sub.cancel_at_period_end,
    )


async def create_subscription_checkout(
    db: Database, partner_id: UUID, venue_id: UUID, payload: CheckoutSessionCreate
) -> CheckoutSessionResponse:
    venue = (
        await db.execute(
            select(PartnerVenue).where(
                PartnerVenue.id == venue_id, PartnerVenue.partner_id == partner_id
            )
        )
    ).scalar_one_or_none()
    if venue is None:
        raise ApiError(404, "venue_not_found", "Partner venue not found.")

    session_id = f"cs_test_{uuid4().hex[:16]}"
    checkout_url = f"https://checkout.samo.travel/session/{session_id}"
    return CheckoutSessionResponse(session_id=session_id, checkout_url=checkout_url)


async def list_invoices(db: Database, partner_id: UUID) -> list[InvoiceDetail]:
    query = (
        select(PartnerInvoice)
        .where(PartnerInvoice.partner_id == partner_id)
        .order_by(PartnerInvoice.created_at.desc())
    )
    invoices = (await db.execute(query)).scalars().all()
    return [
        InvoiceDetail(
            id=inv.id,
            invoice_number=inv.invoice_number,
            amount=inv.amount,
            currency=inv.currency,
            status=inv.status,
            hosted_invoice_url=inv.hosted_invoice_url,
            pdf_url=inv.pdf_url,
            paid_at=inv.paid_at,
            created_at=inv.created_at,
        )
        for inv in invoices
    ]


async def create_portal_session(db: Database, partner_id: UUID) -> PortalSessionResponse:
    partner = await db.get(Partner, partner_id)
    if partner is None:
        raise ApiError(404, "partner_not_found", "Partner identity not found.")
    session_id = f"bps_test_{uuid4().hex[:16]}"
    return PortalSessionResponse(portal_url=f"https://billing.samo.travel/p/session/{session_id}")
