from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from samo.core.admin import AuthenticatedAdmin
from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.admin.schemas import (
    AdminOverview,
    AdminPartnerItem,
    AdminPartnerUpdate,
    AuditLogItem,
    ContentReviewQueue,
    TranslationFeedbackItem,
    UsageMetrics,
)
from samo.modules.admin.service import (
    get_content_review_queue,
    get_overview,
    get_translation_feedback_queue,
    get_usage_metrics,
    list_audit_logs,
    list_partners,
    update_partner,
)

router = APIRouter(prefix="/admin", tags=["admin operations"])
ERRORS = problem_responses(401, 403, 404)


@router.get("/overview", responses=ERRORS)
async def admin_overview(db: Database, _admin: AuthenticatedAdmin) -> AdminOverview:
    return await get_overview(db)


@router.get("/partners", responses=ERRORS)
async def admin_partners(
    db: Database,
    _admin: AuthenticatedAdmin,
    status: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[AdminPartnerItem]:
    return await list_partners(db, status=status, limit=limit)


@router.patch("/partners/{partner_id}", responses=ERRORS)
async def admin_update_partner(
    partner_id: UUID,
    payload: AdminPartnerUpdate,
    db: Database,
    admin: AuthenticatedAdmin,
) -> AdminPartnerItem:
    return await update_partner(db, admin, partner_id, payload)


@router.get("/translation-feedback", responses=ERRORS)
async def admin_translation_feedback(
    db: Database,
    _admin: AuthenticatedAdmin,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[TranslationFeedbackItem]:
    return await get_translation_feedback_queue(db, limit=limit)


@router.get("/usage", responses=ERRORS)
async def admin_usage(db: Database, _admin: AuthenticatedAdmin) -> UsageMetrics:
    return await get_usage_metrics(db)


@router.get("/audit-logs", responses=ERRORS)
async def admin_audit_logs(
    db: Database,
    _admin: AuthenticatedAdmin,
    action: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[AuditLogItem]:
    return await list_audit_logs(db, action=action, limit=limit)


@router.get("/content-review-queue", responses=ERRORS)
async def admin_content_review_queue(
    db: Database, _admin: AuthenticatedAdmin
) -> ContentReviewQueue:
    return await get_content_review_queue(db)
