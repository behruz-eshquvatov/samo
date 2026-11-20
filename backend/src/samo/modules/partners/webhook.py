from hashlib import sha256
from hmac import compare_digest
from uuid import uuid4

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select

from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.partners.models import PaymentWebhookDelivery

router = APIRouter(prefix="/webhooks/v1/payments", tags=["payments"])


class WebhookPayload(BaseModel):
    model_config = ConfigDict(extra="allow")
    event_type: str
    delivery_id: str
    data: dict


@router.post("/{provider}", responses=problem_responses(400, 401))
async def payment_webhook(
    provider: str,
    payload: WebhookPayload,
    request: Request,
    db: Database,
    x_signature: str | None = Header(default=None, alias="X-Signature"),
) -> dict:
    secret = request.app.state.settings.webhook_signing_secret
    if secret is not None:
        expected = sha256(f"{payload.delivery_id}:{secret.get_secret_value()}".encode()).hexdigest()
        if not x_signature or not compare_digest(x_signature, expected):
            raise ApiError(401, "invalid_webhook_signature", "Invalid signature.")

    existing = (
        await db.execute(
            select(PaymentWebhookDelivery).where(
                PaymentWebhookDelivery.provider == provider,
                PaymentWebhookDelivery.delivery_id == payload.delivery_id,
            )
        )
    ).scalar_one_or_none()

    if existing is not None:
        return {"status": "already_processed", "delivery_id": payload.delivery_id}

    delivery = PaymentWebhookDelivery(
        id=uuid4(),
        provider=provider,
        delivery_id=payload.delivery_id,
        event_type=payload.event_type,
        payload=payload.model_dump(),
        status="processed",
    )
    db.add(delivery)
    await db.commit()

    return {"status": "processed", "delivery_id": payload.delivery_id}
