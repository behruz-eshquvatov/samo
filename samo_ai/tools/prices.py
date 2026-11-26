"""Product price lookup behind the `PriceSource` interface.

Sources:
- `CsvPriceSource`: reads the bundled `products_prices_usd.csv` fixture for offline tests and fallback.
- `SamoBackendPriceSource`: queries the Samo backend (`GET /api/v1/prices/search`).
"""

from __future__ import annotations

import csv
import logging
from pathlib import Path
from typing import Protocol

import httpx
from pydantic import BaseModel

from samo_ai.voice.cache import Cache, make_key

logger = logging.getLogger(__name__)


class ProductPriceItem(BaseModel):
    product: str
    price_usd: float
    approx_price_uzs: int
    community: dict | None = None


class PriceSource(Protocol):
    async def search(self, query: str, *, limit: int = 5) -> list[ProductPriceItem]: ...


class CsvPriceSource:
    """In-memory price lookup loaded from `products_prices_usd.csv`."""

    def __init__(self, csv_path: Path, usd_to_uzs: float = 12_500.0) -> None:
        self._usd_to_uzs = usd_to_uzs
        self._items: list[tuple[str, str, float]] = []
        if csv_path.is_file():
            with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
                for row in csv.DictReader(handle):
                    name = (row.get("product") or "").strip()
                    price_raw = (row.get("price") or "").strip()
                    if not name or not price_raw:
                        continue
                    try:
                        price_usd = round(float(price_raw), 2)
                    except ValueError:
                        continue
                    if price_usd < 0:
                        continue
                    self._items.append((name, " ".join(name.lower().split()), price_usd))

    async def search(self, query: str, *, limit: int = 5) -> list[ProductPriceItem]:
        tokens = [t for t in query.strip().lower().split() if t]
        if not tokens:
            return []
        matches = [
            (name, norm, price_usd)
            for name, norm, price_usd in self._items
            if all(token in norm for token in tokens)
        ]
        matches.sort(key=lambda item: (len(item[1]), item[0]))
        return [
            ProductPriceItem(
                product=name,
                price_usd=price_usd,
                approx_price_uzs=round(price_usd * self._usd_to_uzs),
            )
            for name, _, price_usd in matches[:limit]
        ]


class SamoBackendPriceSource:
    """Queries `GET /api/v1/prices/search` on the Samo backend with CSV fallback."""

    def __init__(
        self,
        base_url: str,
        cache: Cache,
        *,
        fallback: CsvPriceSource | None = None,
        timeout_s: float = 5.0,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._cache = cache
        self._fallback = fallback
        self._timeout_s = timeout_s

    async def search(self, query: str, *, limit: int = 5) -> list[ProductPriceItem]:
        cleaned = " ".join(query.strip().lower().split())
        if not cleaned:
            return []
        key = make_key("backend_price", cleaned, limit)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        try:
            async with httpx.AsyncClient(timeout=self._timeout_s, trust_env=False) as client:
                response = await client.get(
                    f"{self._base_url}/api/v1/prices/search",
                    params={"q": query.strip(), "limit": limit},
                )
                response.raise_for_status()
                payload = response.json()
            items = [
                ProductPriceItem(
                    product=item["product"],
                    price_usd=float(item["price_usd"]),
                    approx_price_uzs=int(item["approx_price_uzs"]),
                    community=item.get("community"),
                )
                for item in payload.get("items", [])
            ]
            self._cache.set(key, items, ttl_s=120)
            return items
        except Exception:
            logger.warning("backend price lookup failed, using fallback", exc_info=True)
            if self._fallback is not None:
                return await self._fallback.search(query, limit=limit)
            return []
