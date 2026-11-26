from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.prices.schemas import (
    PriceInquiryCreate,
    PriceInquiryList,
    PriceInquiryView,
    PriceReportCreate,
    PriceReportView,
    ProductPriceSearchResponse,
)
from samo.modules.prices.service import (
    create_price_inquiry,
    create_price_report,
    dismiss_price_inquiry,
    list_pending_inquiries,
    search_product_prices,
)

router = APIRouter(prefix="/prices", tags=["prices"])


@router.get("/search")
async def search_prices(
    db: Database,
    q: Annotated[str, Query(min_length=1, max_length=120)],
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> ProductPriceSearchResponse:
    """Search baseline and tourist-reported product prices in Uzbekistan (USD & UZS)."""
    return await search_product_prices(db, q, limit=limit)


@router.post("/inquiries", status_code=201, responses=problem_responses(401, 404))
async def log_price_inquiry(
    payload: PriceInquiryCreate, db: Database, guest: AuthenticatedGuest
) -> PriceInquiryView:
    """Record a product price check so the app can later ask the tourist what they paid."""
    return await create_price_inquiry(db, guest.id, payload)


@router.get("/inquiries/pending", responses=problem_responses(401))
async def get_pending_inquiries(
    db: Database,
    guest: AuthenticatedGuest,
    limit: Annotated[int, Query(ge=1, le=20)] = 5,
) -> PriceInquiryList:
    """List unanswered price inquiries for follow-up questionnaire prompts."""
    return await list_pending_inquiries(db, guest.id, limit=limit)


@router.post("/inquiries/{inquiry_id}/dismiss", responses=problem_responses(401, 404))
async def dismiss_inquiry(
    inquiry_id: UUID, db: Database, guest: AuthenticatedGuest
) -> PriceInquiryView:
    """Dismiss a pending price inquiry questionnaire."""
    return await dismiss_price_inquiry(db, guest.id, inquiry_id)


@router.post("/reports", status_code=201, responses=problem_responses(401, 404))
async def submit_price_report(
    payload: PriceReportCreate, db: Database, guest: AuthenticatedGuest
) -> PriceReportView:
    """Submit a tourist-to-tourist price report (quoted and/or paid price)."""
    return await create_price_report(db, guest.id, payload)
