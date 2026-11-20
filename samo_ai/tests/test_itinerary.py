from samo_ai.tests.conftest import run


def categories(option) -> set[str]:
    return {stop.category for day in option.days for stop in day.stops}


def test_two_to_three_distinct_variants(engine):
    options = run(engine.deps.planner.build(cities=["Samarkand"], days=2, budget_usd=150))
    assert 2 <= len(options) <= 3
    assert [o.id for o in options] == ["A", "B", "C"][: len(options)]
    signatures = {frozenset(s.place_id for d in o.days for s in d.stops) for o in options}
    assert len(signatures) == len(options)
    for option in options:
        assert option.title and option.estimated_cost_usd > 0
        assert len(option.days) == 2 and all(day.stops for day in option.days)
        assert any("estimate" in warning.lower() for warning in option.warnings)


def test_excluded_categories_never_appear(engine):
    options = run(engine.deps.planner.build(cities=["Tashkent"], days=2, excluded=["museums"]))
    assert options
    for option in options:
        assert not categories(option) & {"museum", "gallery"}


def test_budget_warning_and_multi_city(engine):
    options = run(engine.deps.planner.build(cities=["Samarkand", "Bukhara"], days=3, budget_usd=1))
    assert [day.city for day in options[0].days] == ["Samarkand", "Samarkand", "Bukhara"]
    assert any("budget" in w for w in options[0].warnings)
    assert any("cities" in w for w in options[0].warnings)


def test_legs_have_travel_times(engine):
    option = run(engine.deps.planner.build(cities=["Samarkand"], days=1))[0]
    stops = option.days[0].stops
    assert stops[0].travel_minutes_from_previous is None
    assert all(stop.travel_minutes_from_previous is not None for stop in stops[1:])


def test_modify_no_museums_more_food(engine):
    planner = engine.deps.planner
    option = run(planner.build(cities=["Samarkand"], days=2))[0]
    assert "museum" in categories(option)
    updated = run(planner.modify(option, "no museums, more food"))
    assert "museum" not in categories(updated)
    assert sum(s.category in {"restaurant", "cafe"} for d in updated.days for s in d.stops) > sum(
        s.category in {"restaurant", "cafe"} for d in option.days for s in d.stops)
    assert updated.id == option.id and updated.title == option.title
    assert "museum" in updated.params["excluded"]


def test_modify_swap(engine):
    planner = engine.deps.planner
    option = run(planner.build(cities=["Samarkand"], days=1))[0]
    updated = run(planner.modify(option, "swap the museum for a market"))
    assert "museum" not in categories(updated)
    assert "market" in categories(updated)


def test_titles_follow_language(engine):
    options = run(engine.deps.planner.build(cities=["Samarkand"], days=1, language="uz"))
    assert options[0].title == "Klassik me'morchilik"
