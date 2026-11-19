import hashlib
from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.trips.budget import CENT
from samo.modules.trips.models import Trip, TripExpense, TripExpenseCreation
from samo.modules.trips.schemas import (
    ExpenseCreate,
    ExpenseList,
    ExpensePatch,
    ExpenseView,
    TripListQuery,
)
from samo.modules.trips.service import get_trip_for_update


def expense_view(expense: TripExpense) -> ExpenseView:
    return ExpenseView(
        expense_id=expense.id,
        trip_id=expense.trip_id,
        cost={"amount": expense.amount, "currency": expense.currency},
        category=expense.category,
        spent_at=expense.spent_at,
        note=expense.note,
        version=expense.version,
        created_at=expense.created_at.astimezone(UTC),
        updated_at=expense.updated_at.astimezone(UTC),
    )


async def list_expenses(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, filters: TripListQuery
) -> ExpenseList:
    if not await db.scalar(select(Trip.id).where(Trip.id == trip_id, Trip.guest_id == guest_id)):
        raise ApiError(404, "trip_not_found", "The trip was not found.")

    query = select(TripExpense).where(TripExpense.trip_id == trip_id)
    if filters.cursor is not None:
        cursor_date = await db.scalar(
            query.with_only_columns(TripExpense.created_at).where(TripExpense.id == filters.cursor)
        )
        if cursor_date is None:
            raise ApiError(400, "invalid_cursor", "Use a cursor from this trip's expense list.")
        query = query.where(
            tuple_(TripExpense.created_at, TripExpense.id) < (cursor_date, filters.cursor)
        )
    query = query.order_by(TripExpense.created_at.desc(), TripExpense.id.desc()).limit(
        filters.limit + 1
    )
    expenses = (await db.scalars(query)).all()
    return ExpenseList(
        items=[expense_view(expense) for expense in expenses[: filters.limit]],
        next_cursor=expenses[filters.limit - 1].id if len(expenses) > filters.limit else None,
    )


async def create_expense(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, key: str, payload: ExpenseCreate
) -> ExpenseView:
    await get_trip_for_update(db, guest_id, trip_id)
    amount = payload.cost.amount.quantize(CENT)
    normalized = payload.model_copy(
        update={"cost": payload.cost.model_copy(update={"amount": amount})}
    )
    fingerprint = hashlib.sha256(normalized.model_dump_json().encode()).hexdigest()
    creation = await db.get(TripExpenseCreation, (trip_id, key))
    if creation is not None:
        if creation.request_fingerprint != fingerprint:
            raise ApiError(
                409, "idempotency_conflict", "This key was used for a different expense."
            )
        existing = await db.get(TripExpense, creation.expense_id)
        if existing is None:
            raise ApiError(
                409, "expense_deleted", "The expense recorded with this key was deleted."
            )
        return expense_view(existing)

    now = datetime.now(UTC)
    expense = TripExpense(
        id=uuid4(),
        trip_id=trip_id,
        amount=amount,
        currency=payload.cost.currency,
        category=payload.category,
        spent_at=payload.spent_at,
        note=payload.note,
        version=1,
        created_at=now,
        updated_at=now,
    )
    db.add_all(
        [
            expense,
            TripExpenseCreation(
                trip_id=trip_id,
                idempotency_key=key,
                expense_id=expense.id,
                request_fingerprint=fingerprint,
            ),
        ]
    )
    response = expense_view(expense)
    await db.commit()
    return response


async def expense_for_update(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, expense_id: UUID, expected_version: int
) -> TripExpense:
    await get_trip_for_update(db, guest_id, trip_id)
    expense = await db.scalar(
        select(TripExpense).where(TripExpense.id == expense_id, TripExpense.trip_id == trip_id)
    )
    if expense is None:
        raise ApiError(404, "expense_not_found", "The expense was not found on this trip.")
    if expense.version != expected_version:
        raise ApiError(
            409,
            "expense_version_conflict",
            "Reload the expense and retry with its current version.",
        )
    return expense


async def update_expense(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, expense_id: UUID, payload: ExpensePatch
) -> ExpenseView:
    expense = await expense_for_update(db, guest_id, trip_id, expense_id, payload.expected_version)
    updates = payload.model_dump(exclude_unset=True, exclude={"expected_version", "cost"})
    if payload.cost is not None:
        updates.update(amount=payload.cost.amount.quantize(CENT), currency=payload.cost.currency)
    if any(getattr(expense, field) != value for field, value in updates.items()):
        for field, value in updates.items():
            setattr(expense, field, value)
        expense.version += 1
        expense.updated_at = datetime.now(UTC)
    response = expense_view(expense)
    await db.commit()
    return response


async def delete_expense(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, expense_id: UUID, expected_version: int
) -> None:
    expense = await expense_for_update(db, guest_id, trip_id, expense_id, expected_version)
    await db.delete(expense)
    await db.commit()
