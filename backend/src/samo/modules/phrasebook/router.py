from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel

from samo.core.errors import ApiError, problem_responses
from samo.modules.phrasebook.catalog import (
    CATALOG_VERSION,
    CATEGORY_NAMES,
    PHRASES,
    CategoryCode,
    Phrase,
)
from samo.modules.platform.schemas import LanguageCode

router = APIRouter(prefix="/phrasebook", tags=["phrasebook"])


class PhrasebookCategory(BaseModel):
    code: CategoryCode
    name: str


class PhrasebookCategories(BaseModel):
    version: int
    language: LanguageCode
    items: list[PhrasebookCategory]


class PhrasebookPage(BaseModel):
    version: int
    items: list[Phrase]
    next_cursor: UUID | None


@router.get("/categories")
async def list_categories(language: LanguageCode = "en") -> PhrasebookCategories:
    return PhrasebookCategories(
        version=CATALOG_VERSION,
        language=language,
        items=[
            PhrasebookCategory(code=code, name=names[language])
            for code, names in CATEGORY_NAMES.items()
        ],
    )


@router.get("", responses=problem_responses(400))
async def list_phrases(
    category: CategoryCode | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    cursor: UUID | None = None,
) -> PhrasebookPage:
    phrases = [phrase for phrase in PHRASES if category is None or phrase.category == category]
    if cursor is not None:
        start = next(
            (index for index, phrase in enumerate(phrases) if phrase.phrase_id == cursor), None
        )
        if start is None:
            raise ApiError(400, "invalid_cursor", "Use a cursor from the same phrasebook filter.")
        phrases = phrases[start + 1 :]
    items = phrases[:limit]
    return PhrasebookPage(
        version=CATALOG_VERSION,
        items=items,
        next_cursor=items[-1].phrase_id if len(phrases) > limit else None,
    )
