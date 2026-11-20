import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.config import Settings
from samo.core.errors import ApiError
from samo.modules.guests.models import GuestSession
from samo.modules.guests.schemas import GuestCredentials, OnboardingInput, TripContext
from samo.modules.platform.catalog import DESTINATIONS_BY_ID

TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}")


def invalid_credentials() -> ApiError:
    return ApiError(401, "invalid_guest_credentials", "Valid guest credentials are required.")


def token_hash(token: str) -> str:
    if not TOKEN_PATTERN.fullmatch(token):
        raise invalid_credentials()
    return hashlib.sha256(token.encode("ascii")).hexdigest()


async def authenticate_guest(db: AsyncSession, token: str, *, lock: bool) -> GuestSession:
    query = select(GuestSession).where(GuestSession.access_hash == token_hash(token))
    if lock:
        query = query.with_for_update()
    guest = await db.scalar(query)
    now = datetime.now(UTC)
    if guest is None or guest.access_expires_at <= now or guest.expires_at <= now:
        raise invalid_credentials()
    return guest


def issue_credentials(guest: GuestSession, settings: Settings, now: datetime) -> GuestCredentials:
    access = secrets.token_urlsafe(32)
    refresh = secrets.token_urlsafe(32)
    guest.access_hash = token_hash(access)
    guest.refresh_hash = token_hash(refresh)
    expires_at = guest.expires_at.astimezone(UTC)
    guest.access_expires_at = min(
        expires_at, now + timedelta(seconds=settings.access_token_ttl_seconds)
    )
    return GuestCredentials(
        guest_id=guest.id,
        access_token=access,
        refresh_token=refresh,
        access_expires_at=guest.access_expires_at,
        expires_at=expires_at,
    )


async def create_guest(db: AsyncSession, settings: Settings) -> GuestCredentials:
    now = datetime.now(UTC)
    guest = GuestSession(
        id=uuid4(),
        created_at=now,
        expires_at=now + timedelta(seconds=settings.guest_session_ttl_seconds),
    )
    credentials = issue_credentials(guest, settings, now)
    db.add(guest)
    await db.commit()
    return credentials


async def refresh_guest(db: AsyncSession, settings: Settings, token: str) -> GuestCredentials:
    guest = await db.scalar(
        select(GuestSession).where(GuestSession.refresh_hash == token_hash(token)).with_for_update()
    )
    now = datetime.now(UTC)
    if guest is None or guest.expires_at <= now:
        raise invalid_credentials()
    credentials = issue_credentials(guest, settings, now)
    await db.commit()
    return credentials


async def save_onboarding(
    db: AsyncSession, guest: GuestSession, payload: OnboardingInput
) -> TripContext:
    if payload.starting_destination_id not in DESTINATIONS_BY_ID:
        raise ApiError(422, "unknown_destination", "Choose a supported starting destination.")
    from samo.modules.places.models import RecommendationEvent

    fields = payload.model_dump(exclude={"nickname", "clear_personalization_signals"})
    if "personalization_enabled" not in payload.model_fields_set:
        fields["personalization_enabled"] = guest.personalization_enabled
    context = TripContext.model_validate(fields)
    if not context.personalization_enabled or payload.clear_personalization_signals:
        await db.execute(
            delete(RecommendationEvent).where(RecommendationEvent.guest_id == guest.id)
        )
    guest.onboarding = context.model_dump(mode="json")
    if guest.consents is not None:
        guest.consents = {
            **guest.consents,
            "personalization_enabled": context.personalization_enabled,
        }
    await db.commit()
    return context
