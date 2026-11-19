from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.guests.models import GuestSession
from samo.modules.planning.models import PlanRequest
from samo.modules.planning.schemas import PlanInput, PlanOptions, PlanProgress
from samo.modules.platform.catalog import DESTINATIONS_BY_ID


def progress(job: PlanRequest) -> PlanProgress:
    status = "expired" if job.expires_at <= datetime.now(UTC) else job.status
    return PlanProgress(
        request_id=job.id,
        status=status,
        poll_url=f"/api/v1/plan-requests/{job.id}",
        poll_after_ms=1000 if status in {"queued", "running"} else None,
        created_at=job.created_at.astimezone(UTC),
        expires_at=job.expires_at.astimezone(UTC),
        error_code=job.error_code if status == "failed" else None,
    )


async def enqueue(
    db: AsyncSession,
    guest: GuestSession,
    key: str,
    payload: PlanInput,
    ttl_seconds: int,
) -> PlanProgress:
    if any(city not in DESTINATIONS_BY_ID for city in payload.city_ids):
        raise ApiError(422, "unknown_destination", "Choose supported trip destinations.")

    now = datetime.now(UTC)
    expiry = min(guest.expires_at, now + timedelta(seconds=ttl_seconds))
    stmt = (
        insert(PlanRequest)
        .values(
            id=uuid4(),
            guest_id=guest.id,
            idempotency_key=key,
            payload=payload.model_dump(mode="json"),
            status="queued",
            attempts=0,
            created_at=now,
            available_at=now,
            expires_at=expiry,
        )
        .on_conflict_do_nothing(index_elements=[PlanRequest.guest_id, PlanRequest.idempotency_key])
        .returning(PlanRequest)
    )
    job = await db.scalar(stmt)
    if job is None:
        job = await db.scalar(
            select(PlanRequest).where(
                PlanRequest.guest_id == guest.id, PlanRequest.idempotency_key == key
            )
        )
        if job is None or PlanInput.model_validate(job.payload) != payload:
            raise ApiError(
                409, "idempotency_conflict", "Use a different key for a changed request."
            )

    response = progress(job)
    await db.commit()
    return response


async def get_request(db: AsyncSession, guest_id: UUID, request_id: UUID) -> PlanRequest:
    job = await db.scalar(
        select(PlanRequest).where(PlanRequest.id == request_id, PlanRequest.guest_id == guest_id)
    )
    if job is None:
        raise ApiError(404, "plan_request_not_found", "The plan request was not found.")
    return job


def get_options(job: PlanRequest) -> PlanOptions:
    state = progress(job).status
    if state == "expired":
        raise ApiError(410, "plan_request_expired", "Submit a new plan request.")
    if state == "failed":
        raise ApiError(409, "plan_generation_failed", "The worker could not generate a plan.")
    if state != "completed":
        raise ApiError(409, "plan_not_ready", "The worker is still preparing options.")
    return PlanOptions.model_validate(job.result)
