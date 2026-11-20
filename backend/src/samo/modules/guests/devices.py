from datetime import UTC, datetime
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.db import Base, Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.models import GuestSession
from samo.modules.guests.router import AuthenticatedGuest

router = APIRouter(prefix="/devices", tags=["devices"])


class PushDevice(Base):
    __tablename__ = "push_devices"
    __table_args__ = (UniqueConstraint("provider", "token", name="uq_push_device_provider_token"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    guest_id: Mapped[UUID] = mapped_column(
        ForeignKey("guest_sessions.id", ondelete="CASCADE"), index=True
    )
    provider: Mapped[str] = mapped_column(String(10))
    platform: Mapped[str] = mapped_column(String(10))
    token: Mapped[str] = mapped_column(String(512))
    app_version: Mapped[str | None] = mapped_column(String(40))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class DeviceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    provider: Literal["expo", "apns", "fcm"]
    platform: Literal["ios", "android"]
    push_token: str = Field(min_length=8, max_length=512, pattern=r"^[!-~]+$")
    app_version: str | None = Field(default=None, max_length=40)


class DeviceView(BaseModel):
    device_id: UUID
    provider: Literal["expo", "apns", "fcm"]
    platform: Literal["ios", "android"]
    app_version: str | None
    updated_at: datetime


@router.post("", responses=problem_responses(401, 409))
async def register_device(
    payload: DeviceInput, db: Database, guest: AuthenticatedGuest
) -> DeviceView:
    if payload.provider == "apns" and payload.platform != "ios":
        raise ApiError(422, "invalid_push_platform", "APNs requires an iOS device.")
    device = await db.scalar(
        select(PushDevice)
        .where(PushDevice.provider == payload.provider, PushDevice.token == payload.push_token)
        .with_for_update()
    )
    if device is None:
        device = await insert_device(db, guest.id, payload)
    elif device.guest_id != guest.id:
        expiry = await db.scalar(
            select(GuestSession.expires_at).where(GuestSession.id == device.guest_id)
        )
        if expiry is None or expiry > datetime.now(UTC):
            raise token_conflict()
        await check_device_limit(db, guest.id)
        device.guest_id = guest.id
        device.id = uuid4()
    device.platform = payload.platform
    device.app_version = payload.app_version
    device.updated_at = datetime.now(UTC)
    result = DeviceView(
        device_id=device.id,
        provider=device.provider,
        platform=device.platform,
        app_version=device.app_version,
        updated_at=device.updated_at,
    )
    await db.commit()
    return result


def token_conflict() -> ApiError:
    return ApiError(409, "push_token_in_use", "Unregister the device from its previous session.")


async def insert_device(db: AsyncSession, guest_id: UUID, payload: DeviceInput) -> PushDevice:
    from sqlalchemy.dialects.postgresql import insert

    await check_device_limit(db, guest_id)
    device = await db.scalar(
        insert(PushDevice)
        .values(
            guest_id=guest_id,
            provider=payload.provider,
            token=payload.push_token,
            platform=payload.platform,
            app_version=payload.app_version,
            updated_at=datetime.now(UTC),
        )
        .on_conflict_do_nothing(constraint="uq_push_device_provider_token")
        .returning(PushDevice)
    )
    if device is None:
        raise token_conflict()
    return device


async def check_device_limit(db: AsyncSession, guest_id: UUID) -> None:
    count = await db.scalar(
        select(func.count()).select_from(PushDevice).where(PushDevice.guest_id == guest_id)
    )
    if count >= 20:
        raise ApiError(409, "device_limit", "Unregister an older device first.")


@router.delete("/{device_id}", status_code=204, responses=problem_responses(401))
async def unregister_device(device_id: UUID, db: Database, guest: AuthenticatedGuest) -> Response:
    await db.execute(
        delete(PushDevice).where(PushDevice.id == device_id, PushDevice.guest_id == guest.id)
    )
    await db.commit()
    return Response(status_code=204)
