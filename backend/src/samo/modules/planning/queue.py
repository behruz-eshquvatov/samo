from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from pydantic import BaseModel
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from samo.modules.planning.models import PlanRequest

LEASE_TIME = timedelta(seconds=60)
MAX_ATTEMPTS = 3


@dataclass(frozen=True, slots=True)
class Claim:
    request_id: UUID
    token: UUID
    guest_id: UUID
    kind: str
    payload: dict
    attempt: int


async def claim_next(db: AsyncSession) -> Claim | None:
    now = datetime.now(UTC)
    job = await db.scalar(
        select(PlanRequest)
        .where(
            PlanRequest.expires_at > now,
            ((PlanRequest.status == "queued") & (PlanRequest.available_at <= now))
            | ((PlanRequest.status == "running") & (PlanRequest.lease_expires_at <= now)),
        )
        .order_by(PlanRequest.available_at, PlanRequest.created_at, PlanRequest.id)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if job is None:
        return None
    if job.attempts >= MAX_ATTEMPTS:
        job.status = "failed"
        job.error_code = "worker_attempts_exhausted"
        job.claim_token = None
        job.lease_expires_at = None
        return None

    token = uuid4()
    job.status = "running"
    job.attempts += 1
    job.claim_token = token
    job.lease_expires_at = now + LEASE_TIME
    return Claim(
        request_id=job.id,
        token=token,
        guest_id=job.guest_id,
        kind=job.kind,
        payload=job.payload,
        attempt=job.attempts,
    )


async def finish_claim(db: AsyncSession, claim: Claim, result: BaseModel | None) -> None:
    now = datetime.now(UTC)
    stmt = update(PlanRequest).where(
        PlanRequest.id == claim.request_id,
        PlanRequest.status == "running",
        PlanRequest.claim_token == claim.token,
        PlanRequest.lease_expires_at > now,
        PlanRequest.expires_at > now,
    )
    if result is not None:
        values = {
            "status": "completed",
            "result": result.model_dump(mode="json"),
            "error_code": None,
        }
    elif claim.attempt >= MAX_ATTEMPTS:
        values = {"status": "failed", "error_code": f"{claim.kind}_generation_failed"}
    else:
        values = {"status": "queued", "available_at": now + timedelta(seconds=2**claim.attempt)}
    await db.execute(stmt.values(**values, claim_token=None, lease_expires_at=None))
