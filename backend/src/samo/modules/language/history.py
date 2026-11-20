from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi import APIRouter, Query, Response
from pydantic import BaseModel
from sqlalchemy import DateTime, ForeignKey, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.db import Base, Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.models import GuestSession
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.platform.schemas import LanguageCode

router = APIRouter(prefix="/assistant/conversations", tags=["text services"])
MAX_CONVERSATIONS = 50
MAX_TURNS = 100


class ChatTurn(BaseModel):
    user_text: str
    assistant_text: str
    language: LanguageCode
    created_at: datetime


class AssistantConversation(Base):
    __tablename__ = "assistant_conversations"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    guest_id: Mapped[UUID] = mapped_column(
        ForeignKey("guest_sessions.id", ondelete="CASCADE"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    turns: Mapped[list[dict]] = mapped_column(JSONB)


class ConversationSummary(BaseModel):
    conversation_id: UUID
    created_at: datetime
    updated_at: datetime


class ConversationDetail(ConversationSummary):
    turns: list[ChatTurn]


def summary(chat: AssistantConversation) -> ConversationSummary:
    return ConversationSummary(
        conversation_id=chat.id, created_at=chat.created_at, updated_at=chat.updated_at
    )


async def owned_chat(db: AsyncSession, guest_id: UUID, conversation_id: UUID):
    chat = await db.scalar(
        select(AssistantConversation).where(
            AssistantConversation.id == conversation_id, AssistantConversation.guest_id == guest_id
        )
    )
    if chat is None:
        raise ApiError(404, "conversation_not_found", "Conversation was not found.")
    return chat


async def store_turn(
    db: AsyncSession, guest_id: UUID, conversation_id: UUID | None, turn: ChatTurn
) -> UUID:
    guest = await db.scalar(
        select(GuestSession.id)
        .where(GuestSession.id == guest_id, GuestSession.expires_at > datetime.now(UTC))
        .with_for_update()
    )
    if guest is None:
        raise ApiError(401, "invalid_guest_session", "Guest session has expired.")
    if conversation_id is None:
        count = await db.scalar(
            select(func.count())
            .select_from(AssistantConversation)
            .where(AssistantConversation.guest_id == guest_id)
        )
        if count >= MAX_CONVERSATIONS:
            raise ApiError(409, "conversation_limit", "Delete an older conversation first.")
        chat = AssistantConversation(
            guest_id=guest_id, created_at=turn.created_at, updated_at=turn.created_at, turns=[]
        )
        db.add(chat)
    else:
        chat = await owned_chat(db, guest_id, conversation_id)
    chat.turns = (chat.turns + [turn.model_dump(mode="json")])[-MAX_TURNS:]
    chat.updated_at = turn.created_at
    await db.flush()
    return chat.id


@router.get("", responses=problem_responses(401))
async def list_conversations(
    db: Database,
    guest: AuthenticatedGuest,
    limit: int = Query(50, ge=1, le=50),
) -> list[ConversationSummary]:
    chats = await db.scalars(
        select(AssistantConversation)
        .where(AssistantConversation.guest_id == guest.id)
        .order_by(AssistantConversation.updated_at.desc(), AssistantConversation.id)
        .limit(limit)
    )
    return [summary(chat) for chat in chats]


@router.get("/{conversation_id}", responses=problem_responses(401, 404))
async def read_conversation(
    conversation_id: UUID, db: Database, guest: AuthenticatedGuest
) -> ConversationDetail:
    chat = await owned_chat(db, guest.id, conversation_id)
    return ConversationDetail(**summary(chat).model_dump(), turns=chat.turns)


@router.delete("/{conversation_id}", status_code=204, responses=problem_responses(401, 404))
async def delete_conversation(
    conversation_id: UUID, db: Database, guest: AuthenticatedGuest
) -> Response:
    await db.delete(await owned_chat(db, guest.id, conversation_id))
    await db.commit()
    return Response(status_code=204)
