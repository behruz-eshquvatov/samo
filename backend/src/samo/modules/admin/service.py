from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import func, select

from samo.core.db import Database
from samo.core.errors import ApiError
from samo.modules.admin.models import AuditLog
from samo.modules.admin.schemas import (
    AdminOverview,
    AdminPartnerItem,
    AdminPartnerUpdate,
    AuditLogItem,
    ContentReviewQueue,
    ReviewQueueOfferItem,
    ReviewQueueVenueItem,
    TranslationFeedbackItem,
    UsageMetrics,
)
from samo.modules.guests.models import GuestFeedback, GuestSession
from samo.modules.guides.models import Guide
from samo.modules.partners.models import Partner, PartnerOffer, PartnerVenue
from samo.modules.places.models import Place
from samo.modules.trips.models import Trip


async def get_overview(db: Database) -> AdminOverview:
    places_count = (await db.execute(select(func.count(Place.id)))).scalar_one()
    guides_count = (await db.execute(select(func.count(Guide.id)))).scalar_one()
    trips_count = (await db.execute(select(func.count(Trip.id)))).scalar_one()

    partners_total = (await db.execute(select(func.count(Partner.id)))).scalar_one()
    partners_active = (
        await db.execute(select(func.count(Partner.id)).where(Partner.status == "active"))
    ).scalar_one()
    partners_pending = (
        await db.execute(select(func.count(Partner.id)).where(Partner.status == "pending"))
    ).scalar_one()

    pending_venues = (
        await db.execute(
            select(func.count(PartnerVenue.id)).where(PartnerVenue.verification_status == "pending")
        )
    ).scalar_one()
    pending_offers = (
        await db.execute(
            select(func.count(PartnerOffer.id)).where(PartnerOffer.status == "pending_review")
        )
    ).scalar_one()

    return AdminOverview(
        places_count=places_count,
        guides_count=guides_count,
        trips_count=trips_count,
        partners_total=partners_total,
        partners_active=partners_active,
        partners_pending=partners_pending,
        pending_reviews_count=pending_venues + pending_offers,
    )


async def list_partners(
    db: Database, status: str | None = None, limit: int = 50
) -> list[AdminPartnerItem]:
    query = select(Partner).order_by(Partner.created_at.desc()).limit(limit)
    if status is not None:
        query = query.where(Partner.status == status)

    partners = (await db.execute(query)).scalars().all()
    results = []
    for partner in partners:
        venues_count = (
            await db.execute(
                select(func.count(PartnerVenue.id)).where(PartnerVenue.partner_id == partner.id)
            )
        ).scalar_one()
        results.append(
            AdminPartnerItem(
                id=partner.id,
                name=partner.name,
                status=partner.status,
                contact_email=partner.contact_email,
                created_at=partner.created_at,
                venues_count=venues_count,
            )
        )
    return results


async def update_partner(
    db: Database, admin_id: str, partner_id: UUID, payload: AdminPartnerUpdate
) -> AdminPartnerItem:
    partner = await db.get(Partner, partner_id)
    if partner is None:
        raise ApiError(404, "partner_not_found", "Partner organization not found.")

    partner.status = payload.status
    audit_entry = AuditLog(
        id=uuid4(),
        actor_id=admin_id,
        actor_type="admin",
        action=f"partner_{payload.status}",
        target_type="partner",
        target_id=str(partner_id),
        details={"status": payload.status, "reason": payload.reason},
    )
    db.add(audit_entry)
    await db.commit()
    await db.refresh(partner)

    venues_count = (
        await db.execute(
            select(func.count(PartnerVenue.id)).where(PartnerVenue.partner_id == partner.id)
        )
    ).scalar_one()

    return AdminPartnerItem(
        id=partner.id,
        name=partner.name,
        status=partner.status,
        contact_email=partner.contact_email,
        created_at=partner.created_at,
        venues_count=venues_count,
    )


async def get_translation_feedback_queue(
    db: Database, limit: int = 50
) -> list[TranslationFeedbackItem]:
    query = (
        select(GuestFeedback)
        .where(GuestFeedback.kind == "translation")
        .order_by(GuestFeedback.created_at.desc())
        .limit(limit)
    )
    records = (await db.execute(query)).scalars().all()
    return [
        TranslationFeedbackItem(
            id=item.id,
            guest_id=item.guest_id,
            source_language=item.payload.get("source_language", "unknown"),
            target_language=item.payload.get("target_language", "unknown"),
            correction=item.payload.get("correction", ""),
            created_at=item.created_at,
        )
        for item in records
    ]


async def get_usage_metrics(db: Database) -> UsageMetrics:
    active_guests = (await db.execute(select(func.count(GuestSession.id)))).scalar_one()
    return UsageMetrics(
        total_ai_requests=0,
        estimated_ai_cost_usd=Decimal("0.00"),
        total_routing_requests=0,
        active_guest_sessions=active_guests,
    )


async def list_audit_logs(
    db: Database, action: str | None = None, limit: int = 50
) -> list[AuditLogItem]:
    query = select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)
    if action is not None:
        query = query.where(AuditLog.action == action)
    entries = (await db.execute(query)).scalars().all()
    return [
        AuditLogItem(
            id=entry.id,
            actor_id=entry.actor_id,
            actor_type=entry.actor_type,
            action=entry.action,
            target_type=entry.target_type,
            target_id=entry.target_id,
            details=entry.details,
            created_at=entry.created_at,
        )
        for entry in entries
    ]


async def get_content_review_queue(db: Database) -> ContentReviewQueue:
    venue_query = (
        select(PartnerVenue, Place)
        .join(Place, Place.id == PartnerVenue.place_id)
        .where(PartnerVenue.verification_status == "pending")
        .order_by(PartnerVenue.created_at.asc())
    )
    venue_rows = (await db.execute(venue_query)).all()
    pending_venues = [
        ReviewQueueVenueItem(
            venue_id=venue.id,
            partner_id=venue.partner_id,
            place_id=venue.place_id,
            place_name=place.names.get("en") or next(iter(place.names.values()), "Venue"),
            verification_status=venue.verification_status,
            proposed_changes=venue.proposed_changes,
            created_at=venue.created_at,
        )
        for venue, place in venue_rows
    ]

    offer_query = (
        select(PartnerOffer)
        .where(PartnerOffer.status == "pending_review")
        .order_by(PartnerOffer.created_at.asc())
    )
    offer_rows = (await db.execute(offer_query)).scalars().all()
    pending_offers = [
        ReviewQueueOfferItem(
            offer_id=offer.id,
            venue_id=offer.venue_id,
            title=offer.title,
            description=offer.description,
            discount_percent=offer.discount_percent,
            status=offer.status,
            is_sponsored=offer.is_sponsored,
            created_at=offer.created_at,
        )
        for offer in offer_rows
    ]

    return ContentReviewQueue(pending_venues=pending_venues, pending_offers=pending_offers)
