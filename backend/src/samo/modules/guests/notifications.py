from datetime import date, datetime, time
from uuid import NAMESPACE_URL, UUID, uuid5

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, model_validator
from sqlalchemy import select

from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.models import GuestSession
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.places.hours import LOCAL_TIME
from samo.modules.trips.models import Trip, TripDay

router = APIRouter(tags=["notifications"])


class Preferences(BaseModel):
    model_config = ConfigDict(extra="forbid")

    daily_briefing: bool = True
    quiet_start: time | None = None
    quiet_end: time | None = None

    @model_validator(mode="after")
    def validate_quiet_hours(self):
        if (self.quiet_start is None) != (self.quiet_end is None):
            raise ValueError("Provide both quiet hours.")
        if self.quiet_start is not None and (self.quiet_start.tzinfo or self.quiet_end.tzinfo):
            raise ValueError("Quiet hours use local Asia/Tashkent time.")
        return self

    def is_quiet(self, now: time) -> bool:
        if self.quiet_start is None or self.quiet_end is None:
            return False
        if self.quiet_start <= self.quiet_end:
            return self.quiet_start <= now < self.quiet_end
        return now >= self.quiet_start or now < self.quiet_end


class Notification(BaseModel):
    notification_id: UUID
    kind: str = "daily_briefing"
    trip_id: UUID
    date: date
    read: bool


class NotificationPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    read: bool


async def current_notifications(
    db: Database, guest: GuestSession, *, hide_during_quiet: bool
) -> list[Notification]:
    if not (guest.consents or {}).get("notifications_enabled"):
        return []
    state = guest.notification_state or {}
    preferences = Preferences.model_validate(state.get("preferences", {}))
    now = datetime.now(LOCAL_TIME)
    if not preferences.daily_briefing or (hide_during_quiet and preferences.is_quiet(now.time())):
        return []
    today = now.date()
    read = state.get("read", {}) if state.get("date") == str(today) else {}
    trip_ids = (
        await db.scalars(
            select(Trip.id)
            .join(TripDay, TripDay.trip_id == Trip.id)
            .where(
                Trip.guest_id == guest.id, Trip.completion.is_(None), TripDay.local_date == today
            )
            .order_by(Trip.created_at.desc(), Trip.id)
            .limit(50)
        )
    ).all()
    items = []
    for trip_id in trip_ids:
        notification_id = uuid5(NAMESPACE_URL, f"samo/briefing/{guest.id}/{trip_id}/{today}")
        items.append(
            Notification(
                notification_id=notification_id,
                trip_id=trip_id,
                date=today,
                read=read.get(str(notification_id), False),
            )
        )
    return items


@router.put("/notification-preferences", responses=problem_responses(401))
async def put_preferences(
    payload: Preferences, db: Database, guest: AuthenticatedGuest
) -> Preferences:
    guest.notification_state = {
        **(guest.notification_state or {}),
        "preferences": payload.model_dump(mode="json"),
    }
    await db.commit()
    return payload


@router.get("/notifications", responses=problem_responses(401))
async def list_notifications(db: Database, guest: AuthenticatedGuest) -> list[Notification]:
    return await current_notifications(db, guest, hide_during_quiet=True)


@router.patch("/notifications/{notification_id}", responses=problem_responses(401, 404))
async def update_notification(
    notification_id: UUID, payload: NotificationPatch, db: Database, guest: AuthenticatedGuest
) -> Notification:
    items = await current_notifications(db, guest, hide_during_quiet=False)
    notification = next((item for item in items if item.notification_id == notification_id), None)
    if notification is None:
        raise ApiError(404, "notification_not_found", "The notification was not found.")
    current = str(notification.date)
    state = guest.notification_state or {}
    read = state.get("read", {}) if state.get("date") == current else {}
    guest.notification_state = {
        **state,
        "date": current,
        "read": {**read, str(notification_id): payload.read},
    }
    await db.commit()
    return notification.model_copy(update={"read": payload.read})
