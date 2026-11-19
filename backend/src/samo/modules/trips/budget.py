from collections import defaultdict
from datetime import UTC
from decimal import Decimal
from typing import get_args

from samo.modules.guests.schemas import Money
from samo.modules.planning.schemas import PlanTransfer
from samo.modules.stays.schemas import StaySummary
from samo.modules.trips.models import Trip, TripBudget
from samo.modules.trips.schemas import (
    BudgetCategory,
    BudgetCategoryEstimate,
    CurrencyTotal,
    TripBudgetSettings,
    TripBudgetSummary,
)

CATEGORIES: tuple[BudgetCategory, ...] = get_args(BudgetCategory)
CENT = Decimal("0.01")


def read_settings(budget: TripBudget) -> TripBudgetSettings:
    return TripBudgetSettings(
        limit=Money(amount=budget.amount.quantize(CENT), currency=budget.currency),
        category_caps=budget.category_caps,
    )


def currency_totals(amounts: dict[str, Decimal]) -> list[CurrencyTotal]:
    return [
        CurrencyTotal(currency=currency, amount=amount.quantize(CENT))
        for currency, amount in sorted(amounts.items())
    ]


def summarize_budget(trip: Trip) -> TripBudgetSummary:
    settings = read_settings(trip.budget_settings)
    category_amounts = {category: defaultdict(Decimal) for category in CATEGORIES}
    unknown_nights = 0
    unknown_transfers = 0
    unknown_activities = 0
    for day in trip.days:
        if day.local_date < trip.end_date:
            stay = StaySummary.model_validate(day.overnight_stay) if day.overnight_stay else None
            if stay is not None and stay.nightly_estimate is not None:
                price = stay.nightly_estimate.price
                category_amounts["lodging"][price.currency] += price.amount
            else:
                unknown_nights += 1
        if day.arrival_transfer is not None:
            transfer = PlanTransfer.model_validate(day.arrival_transfer)
            if transfer.option is not None and transfer.option.fare is not None:
                fare = transfer.option.fare
                category_amounts["intercity_transport"][fare.currency] += fare.amount
            else:
                unknown_transfers += 1
        unknown_activities += len(day.stops)

    unknown_counts = {
        "lodging": unknown_nights,
        "intercity_transport": unknown_transfers,
        "activities": unknown_activities,
    }
    totals: dict[str, Decimal] = defaultdict(Decimal)
    for amounts in category_amounts.values():
        for currency, amount in amounts.items():
            totals[currency] += amount

    warnings = ["planned_costs_incomplete", "actual_spending_unavailable"]
    if any(currency != settings.limit.currency for currency in totals):
        warnings.append("estimates_in_other_currencies")
    return TripBudgetSummary(
        **settings.model_dump(),
        trip_id=trip.id,
        version=trip.version,
        updated_at=trip.updated_at.astimezone(UTC),
        estimated_totals=currency_totals(totals),
        categories=[
            BudgetCategoryEstimate(
                category=category,
                estimated_totals=currency_totals(category_amounts[category]),
                unknown_cost_count=unknown_counts.get(category),
            )
            for category in CATEGORIES
        ],
        actual_totals=None,
        warnings=warnings,
    )
