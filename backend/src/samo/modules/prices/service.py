import csv
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from statistics import median
from uuid import NAMESPACE_DNS, UUID, uuid4, uuid5

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.prices.models import ProductPrice, ProductPriceInquiry, ProductPriceReport
from samo.modules.prices.schemas import (
    CommunityPriceStats,
    PriceInquiryCreate,
    PriceInquiryList,
    PriceInquiryView,
    PriceReportCreate,
    PriceReportView,
    ProductPriceItem,
    ProductPriceSearchResponse,
)

DEFAULT_USD_TO_UZS = 12_500
DEFAULT_CSV_PATH = Path(__file__).resolve().parents[4] / "data" / "products_prices_usd.csv"


def _normalize_name(name: str) -> str:
    return " ".join(name.strip().lower().split())


def _to_usd(amount: Decimal | None, currency: str, usd_to_uzs: int) -> Decimal | None:
    if amount is None:
        return None
    if currency == "USD":
        return amount.quantize(Decimal("0.01"))
    return (amount / Decimal(usd_to_uzs)).quantize(Decimal("0.01"))


def _to_uzs(amount_usd: Decimal | None, usd_to_uzs: int) -> int | None:
    if amount_usd is None:
        return None
    return int((amount_usd * usd_to_uzs).quantize(Decimal("1")))


def parse_product_prices_csv(csv_path: Path = DEFAULT_CSV_PATH) -> list[dict]:
    """Parse and deduplicate product rows from products_prices_usd.csv."""
    if not csv_path.is_file():
        return []

    seen: set[str] = set()
    rows: list[dict] = []
    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for raw in reader:
            name = (raw.get("product") or "").strip()
            price_raw = (raw.get("price") or "").strip()
            if not name or not price_raw:
                continue
            normalized = _normalize_name(name)
            if normalized in seen:
                continue
            try:
                price_usd = Decimal(price_raw).quantize(Decimal("0.01"))
            except InvalidOperation:
                continue
            if price_usd < 0:
                continue
            seen.add(normalized)
            rows.append(
                {
                    "id": uuid5(NAMESPACE_DNS, f"samo.product_price:{normalized}"),
                    "name": name[:300],
                    "normalized_name": normalized[:300],
                    "price_usd": price_usd,
                }
            )
    return rows


def compute_community_stats(
    reports: list[ProductPriceReport],
    baseline_usd: Decimal | None = None,
    usd_to_uzs: int = DEFAULT_USD_TO_UZS,
) -> CommunityPriceStats | None:
    """Aggregate tourist-submitted reports, trimming extreme outliers when enough data exists."""
    if not reports:
        return None

    def _filter_outliers(values: list[Decimal]) -> list[Decimal]:
        if baseline_usd is not None and baseline_usd > 0 and len(values) >= 3:
            low = baseline_usd * Decimal("0.1")
            high = baseline_usd * Decimal("10")
            filtered = [v for v in values if low <= v <= high]
            if filtered:
                return filtered
        return values

    paid = _filter_outliers(
        [r.paid_price_usd for r in reports if r.paid_price_usd is not None]
    )
    quoted = _filter_outliers(
        [r.quoted_price_usd for r in reports if r.quoted_price_usd is not None]
    )

    median_paid = Decimal(str(median(paid))).quantize(Decimal("0.01")) if paid else None
    median_quoted = Decimal(str(median(quoted))).quantize(Decimal("0.01")) if quoted else None

    return CommunityPriceStats(
        report_count=len(reports),
        median_paid_usd=median_paid,
        approx_median_paid_uzs=_to_uzs(median_paid, usd_to_uzs),
        min_paid_usd=min(paid) if paid else None,
        max_paid_usd=max(paid) if paid else None,
        median_quoted_usd=median_quoted,
        approx_median_quoted_uzs=_to_uzs(median_quoted, usd_to_uzs),
    )


SEARCH_ALIASES: dict[str, str] = {
    "non": "bread",
    "ekmek": "bread",
    "brot": "bread",
    "choy": "tea",
    "çay": "tea",
    "tee": "tea",
    "qahva": "coffee",
    "kahve": "coffee",
    "kaffee": "coffee",
    "suv": "water",
    "su": "water",
    "wasser": "water",
    "sut": "milk",
    "süt": "milk",
    "milch": "milk",
    "olma": "apple",
    "elma": "apple",
    "apfel": "apple",
    "shakar": "sugar",
    "şeker": "sugar",
    "zucker": "sugar",
    "guruch": "rice",
    "pirinç": "rice",
    "reis": "rice",
    "yogurt": "yogurt",
    "yoğurt": "yogurt",
    "joghurt": "yogurt",
    "shokolad": "chocolate",
    "çikolata": "chocolate",
    "schokolade": "chocolate",
}


async def search_product_prices(
    db: AsyncSession,
    query: str,
    limit: int = 10,
    usd_to_uzs: int = DEFAULT_USD_TO_UZS,
) -> ProductPriceSearchResponse:
    tokens = [SEARCH_ALIASES.get(t, t) for t in query.strip().lower().split() if t]
    if not tokens:
        return ProductPriceSearchResponse(items=[], total=0, usd_to_uzs=usd_to_uzs)

    stmt = select(ProductPrice)
    for token in tokens:
        stmt = stmt.where(ProductPrice.normalized_name.contains(token))
    stmt = stmt.order_by(func.length(ProductPrice.normalized_name), ProductPrice.name).limit(limit)

    rows = (await db.scalars(stmt)).all()
    if not rows:
        return ProductPriceSearchResponse(items=[], total=0, usd_to_uzs=usd_to_uzs)

    product_ids = [r.id for r in rows]
    norm_names = [r.normalized_name for r in rows]
    reports = (
        await db.scalars(
            select(ProductPriceReport).where(
                or_(
                    ProductPriceReport.product_id.in_(product_ids),
                    ProductPriceReport.normalized_name.in_(norm_names),
                )
            )
        )
    ).all()

    items: list[ProductPriceItem] = []
    for row in rows:
        matched_reports = [
            rep
            for rep in reports
            if rep.product_id == row.id or rep.normalized_name == row.normalized_name
        ]
        items.append(
            ProductPriceItem(
                product_id=row.id,
                product=row.name,
                price_usd=row.price_usd,
                approx_price_uzs=_to_uzs(row.price_usd, usd_to_uzs) or 0,
                community=compute_community_stats(matched_reports, row.price_usd, usd_to_uzs),
            )
        )
    return ProductPriceSearchResponse(items=items, total=len(items), usd_to_uzs=usd_to_uzs)


def _inquiry_view(row: ProductPriceInquiry) -> PriceInquiryView:
    return PriceInquiryView(
        inquiry_id=row.id,
        product_id=row.product_id,
        query_text=row.query_text,
        product_name=row.product_name,
        city=row.city,
        status=row.status,  # type: ignore[arg-type]
        created_at=row.created_at.astimezone(UTC),
        answered_at=row.answered_at.astimezone(UTC) if row.answered_at else None,
    )


async def create_price_inquiry(
    db: AsyncSession, guest_id: UUID, payload: PriceInquiryCreate
) -> PriceInquiryView:
    product_name = payload.product_name
    if payload.product_id is not None:
        product = await db.get(ProductPrice, payload.product_id)
        if product is None:
            raise ApiError(404, "product_not_found", "The product was not found.")
        product_name = product_name or product.name
    inquiry = ProductPriceInquiry(
        id=uuid4(),
        guest_id=guest_id,
        product_id=payload.product_id,
        query_text=payload.query_text.strip(),
        product_name=(product_name or payload.query_text).strip()[:300],
        city=payload.city.strip() if payload.city else None,
        status="pending",
    )
    db.add(inquiry)
    await db.commit()
    await db.refresh(inquiry)
    return _inquiry_view(inquiry)


async def list_pending_inquiries(
    db: AsyncSession, guest_id: UUID, limit: int = 5
) -> PriceInquiryList:
    rows = (
        await db.scalars(
            select(ProductPriceInquiry)
            .where(
                ProductPriceInquiry.guest_id == guest_id,
                ProductPriceInquiry.status == "pending",
            )
            .order_by(ProductPriceInquiry.created_at.desc())
            .limit(limit)
        )
    ).all()
    return PriceInquiryList(items=[_inquiry_view(r) for r in rows])


async def dismiss_price_inquiry(
    db: AsyncSession, guest_id: UUID, inquiry_id: UUID
) -> PriceInquiryView:
    inquiry = await db.get(ProductPriceInquiry, inquiry_id)
    if inquiry is None or inquiry.guest_id != guest_id:
        raise ApiError(404, "inquiry_not_found", "The price inquiry was not found.")
    inquiry.status = "dismissed"
    await db.commit()
    await db.refresh(inquiry)
    return _inquiry_view(inquiry)


async def create_price_report(
    db: AsyncSession,
    guest_id: UUID,
    payload: PriceReportCreate,
    usd_to_uzs: int = DEFAULT_USD_TO_UZS,
) -> PriceReportView:
    product_id = payload.product_id
    if product_id is not None:
        product = await db.get(ProductPrice, product_id)
        if product is None:
            raise ApiError(404, "product_not_found", "The product was not found.")

    now = datetime.now(UTC)
    if payload.inquiry_id is not None:
        inquiry = await db.get(ProductPriceInquiry, payload.inquiry_id)
        if inquiry is None or inquiry.guest_id != guest_id:
            raise ApiError(404, "inquiry_not_found", "The price inquiry was not found.")
        inquiry.status = "answered"
        inquiry.answered_at = now
        if product_id is None:
            product_id = inquiry.product_id

    normalized = _normalize_name(payload.product_name)[:300]
    report = ProductPriceReport(
        id=uuid4(),
        guest_id=guest_id,
        product_id=product_id,
        inquiry_id=payload.inquiry_id,
        product_name=payload.product_name.strip()[:300],
        normalized_name=normalized,
        quoted_price=payload.quoted_price,
        paid_price=payload.paid_price,
        currency=payload.currency,
        quoted_price_usd=_to_usd(payload.quoted_price, payload.currency, usd_to_uzs),
        paid_price_usd=_to_usd(payload.paid_price, payload.currency, usd_to_uzs),
        city=payload.city.strip() if payload.city else None,
        venue_type=payload.venue_type,
        bought=payload.bought,
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return PriceReportView(
        report_id=report.id,
        product_id=report.product_id,
        inquiry_id=report.inquiry_id,
        product_name=report.product_name,
        quoted_price=report.quoted_price,
        paid_price=report.paid_price,
        currency=report.currency,  # type: ignore[arg-type]
        quoted_price_usd=report.quoted_price_usd,
        paid_price_usd=report.paid_price_usd,
        city=report.city,
        venue_type=report.venue_type,  # type: ignore[arg-type]
        bought=report.bought,
        created_at=report.created_at.astimezone(UTC),
    )
