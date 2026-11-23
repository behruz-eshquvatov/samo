import pytest

from samo_ai.nlp.normalize import (
    canonical_city,
    cyrillic_to_latin,
    extract_amounts,
    find_cities,
    latin_to_cyrillic,
    parse_budget_usd,
    parse_days,
    to_usd,
)


@pytest.mark.parametrize(
    ("text", "value", "currency"),
    [
        ("yuz ming so'm", 100_000, "UZS"),
        ("100 минг сум", 100_000, "UZS"),
        ("100,000 UZS", 100_000, "UZS"),
        ("100 000 so'm", 100_000, "UZS"),
        ("one hundred thousand soum", 100_000, "UZS"),
        ("двести пятьдесят тысяч сумов", 250_000, "UZS"),
        ("ikki yuz ellik ming so‘m", 250_000, "UZS"),
        ("$25", 25, "USD"),
        ("500 долларов", 500, "USD"),
        ("1.5 million soum", 1_500_000, "UZS"),
        ("100k sum", 100_000, "UZS"),
        ("two hundred and fifty dollars", 250, "USD"),
    ],
)
def test_spoken_and_written_amounts(text, value, currency):
    amounts = extract_amounts(text)
    assert amounts, text
    assert amounts[0].value == value
    assert amounts[0].currency == currency


def test_several_amounts_and_uzbek_suffixes():
    values = [a.value for a in extract_amounts("250 ming so'm, ikkitasini olsangiz 200 mingdan beraman")]
    assert values == [250_000, 200_000]


def test_words_that_only_look_like_numbers_are_ignored():
    assert extract_amounts("biz birga boramiz") == []
    assert extract_amounts("hello there") == []


def test_currency_conversion():
    amount = extract_amounts("125 000 so'm")[0]
    assert to_usd(amount, 12_500) == 10
    assert parse_budget_usd("my budget is $100", 12_500) == 100
    assert parse_budget_usd("1 250 000 so'm", 12_500) == 100
    assert parse_budget_usd("budget 2500000", 12_500) == 200  # no currency, big number → soum


@pytest.mark.parametrize(
    ("text", "days"),
    [("2 days", 2), ("ikki kun", 2), ("три дня", 3), ("a week", 7), ("one-day plan", 1), ("weekend", 2), ("hello", None)],
)
def test_days(text, days):
    assert parse_days(text) == days


def test_transliteration_round_trip():
    assert latin_to_cyrillic("O'zbekiston") == "Ўзбекистон"
    assert latin_to_cyrillic("Samarqand") == "Самарқанд"
    assert latin_to_cyrillic("g‘isht") == "ғишт"
    assert cyrillic_to_latin("Ўзбекистон") == "O'zbekiston"
    assert cyrillic_to_latin("Тошкент") == "Toshkent"
    assert cyrillic_to_latin("ер") == "yer"


def test_city_names():
    assert canonical_city("Samarqand") == "Samarkand"
    assert canonical_city("Самарканд") == "Samarkand"
    assert canonical_city("toshkent") == "Tashkent"
    assert find_cities("2 days in Samarqand then Buxoro") == ["Samarkand", "Bukhara"]
    assert find_cities("Составь план на 2 дня в Самарканде") == ["Samarkand"]
