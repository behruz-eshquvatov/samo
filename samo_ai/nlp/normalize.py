"""Deterministic text normalization: Uzbek transliteration, spoken amounts, currencies, city names.

Numbers are parsed here, never by the LLM, because prices must survive translation exactly.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# --- Apostrophes and transliteration -------------------------------------------------------

_APOSTROPHES = re.compile(r"[ʻʼ’‘`´]")


def normalize_apostrophes(text: str) -> str:
    """Map the many apostrophe forms used in Uzbek Latin (o‘, gʻ, ʼ) to a plain '."""
    return _APOSTROPHES.sub("'", text)


_LAT_DIGRAPHS = {"o'": "ў", "g'": "ғ", "sh": "ш", "ch": "ч", "yo": "ё", "yu": "ю", "ya": "я"}
_LAT_SINGLE = {
    "a": "а", "b": "б", "d": "д", "e": "е", "f": "ф", "g": "г", "h": "ҳ", "i": "и", "j": "ж",
    "k": "к", "l": "л", "m": "м", "n": "н", "o": "о", "p": "п", "q": "қ", "r": "р", "s": "с",
    "t": "т", "u": "у", "v": "в", "x": "х", "y": "й", "z": "з", "'": "ъ", "c": "с", "w": "в",
}
_CYR_TO_LAT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "ғ": "g'", "д": "d", "ё": "yo", "ж": "j", "з": "z",
    "и": "i", "й": "y", "к": "k", "қ": "q", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p",
    "р": "r", "с": "s", "т": "t", "у": "u", "ў": "o'", "ф": "f", "х": "x", "ҳ": "h", "ц": "s",
    "ч": "ch", "ш": "sh", "щ": "sh", "ъ": "'", "ь": "", "ы": "i", "э": "e", "ю": "yu", "я": "ya",
}
_VOWELS_CYR = set("аеёиоуўэюя")


def _match_case(source: str, target: str) -> str:
    if source.isupper() and len(source) > 1:
        return target.upper()
    if source[:1].isupper():
        return target[:1].upper() + target[1:]
    return target


def latin_to_cyrillic(text: str) -> str:
    """Uzbek Latin → Uzbek Cyrillic. Word-initial `e` becomes `э`, `ye` becomes `е`."""
    text = normalize_apostrophes(text)
    out: list[str] = []
    i = 0
    while i < len(text):
        pair = text[i : i + 2]
        lower_pair = pair.lower()
        word_start = i == 0 or not text[i - 1].isalpha()
        if lower_pair == "ye" and word_start:
            out.append(_match_case(pair[0], "е"))
            i += 2
            continue
        if lower_pair in _LAT_DIGRAPHS:
            out.append(_match_case(pair, _LAT_DIGRAPHS[lower_pair]))
            i += 2
            continue
        char = text[i]
        lower = char.lower()
        if lower == "e" and word_start:
            out.append(_match_case(char, "э"))
        elif lower in _LAT_SINGLE and (lower != "'" or (i > 0 and text[i - 1].isalpha())):
            out.append(_match_case(char, _LAT_SINGLE[lower]))
        else:
            out.append(char)
        i += 1
    return "".join(out)


def cyrillic_to_latin(text: str) -> str:
    """Uzbek (or Russian) Cyrillic → Uzbek Latin."""
    out: list[str] = []
    for i, char in enumerate(text):
        lower = char.lower()
        if lower == "е":
            previous = text[i - 1].lower() if i else ""
            latin = "ye" if (not previous.isalpha() or previous in _VOWELS_CYR) else "e"
        elif lower in _CYR_TO_LAT:
            latin = _CYR_TO_LAT[lower]
        else:
            out.append(char)
            continue
        out.append(_match_case(char, latin) if latin else "")
    return "".join(out)


# --- Spoken and written amounts ---------------------------------------------------------------

_UNITS = {
    # Uzbek (Latin; Cyrillic input is transliterated first)
    "nol": 0, "bir": 1, "ikki": 2, "uch": 3, "to'rt": 4, "besh": 5, "olti": 6, "yetti": 7,
    "sakkiz": 8, "to'qqiz": 9, "o'n": 10, "yigirma": 20, "o'ttiz": 30, "qirq": 40,
    "ellik": 50, "oltmish": 60, "yetmish": 70, "sakson": 80, "to'qson": 90,
    "bitta": 1, "ikkita": 2, "uchta": 3, "to'rtta": 4, "beshta": 5,
    # Russian
    "ноль": 0, "один": 1, "одна": 1, "одно": 1, "два": 2, "две": 2, "три": 3, "четыре": 4,
    "пять": 5, "шесть": 6, "семь": 7, "восемь": 8, "девять": 9, "десять": 10,
    "одиннадцать": 11, "двенадцать": 12, "тринадцать": 13, "четырнадцать": 14,
    "пятнадцать": 15, "шестнадцать": 16, "семнадцать": 17, "восемнадцать": 18,
    "девятнадцать": 19, "двадцать": 20, "тридцать": 30, "сорок": 40, "пятьдесят": 50,
    "шестьдесят": 60, "семьдесят": 70, "восемьдесят": 80, "девяносто": 90, "сто": 100,
    "двести": 200, "триста": 300, "четыреста": 400, "пятьсот": 500, "шестьсот": 600,
    "семьсот": 700, "восемьсот": 800, "девятьсот": 900,
    # English
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13,
    "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17, "eighteen": 18,
    "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60,
    "seventy": 70, "eighty": 80, "ninety": 90,
}
_HUNDRED = {"yuz", "hundred"}
_SCALES = {
    "ming": 1_000, "thousand": 1_000, "k": 1_000, "тысяча": 1_000, "тысячи": 1_000,
    "тысяч": 1_000, "тыс": 1_000, "тыщ": 1_000, "тыщи": 1_000,
    "million": 1_000_000, "mln": 1_000_000, "millions": 1_000_000, "миллион": 1_000_000,
    "миллиона": 1_000_000, "миллионов": 1_000_000, "млн": 1_000_000,
}
_CURRENCIES = {
    "UZS": {"so'm", "som", "sum", "soum", "sum'", "uzs", "сум", "сўм", "сумов", "сума", "сом",
            "so'mga", "so'mdan", "so'mlik"},
    "USD": {"$", "dollar", "dollars", "dollarga", "usd", "доллар", "доллара", "долларов",
            "бакс", "баксов"},
    "EUR": {"€", "euro", "euros", "eur", "евро"},
    "RUB": {"rubl", "ruble", "rubles", "рубль", "рубля", "рублей", "руб"},
}
_CURRENCY_OF = {word: code for code, words in _CURRENCIES.items() for word in words}
_JOINERS = {"and", "и"}
# Uzbek case and other suffixes that can follow a number word: "200 mingdan", "yuz mingga".
_UZ_SUFFIXES = ("dan", "ga", "da", "ni", "ning", "lik", "tadan", "ta")
_TOKEN = re.compile(r"\$|€|\d+(?:[.,]\d+)*k?\b|[^\W\d_]+(?:'[^\W\d_]+)*", re.UNICODE)


@dataclass(frozen=True)
class Amount:
    """A number found in text, with its currency when one was stated."""

    value: float
    currency: str | None
    text: str


def _parse_digits(token: str) -> float | None:
    multiplier = 1
    if token.endswith("k"):
        token, multiplier = token[:-1], 1_000
    groups = re.split(r"[.,]", token)
    if len(groups) == 1:
        return float(token) * multiplier
    if all(len(group) == 3 for group in groups[1:]):
        return float("".join(groups)) * multiplier
    if len(groups) == 2:
        return float(f"{groups[0]}.{groups[1]}") * multiplier
    return None


def _number_value(token: str) -> tuple[str, float] | None:
    """Classify one token: ('unit', v), ('hundred', 100), ('scale', v) or None."""
    if token[0].isdigit():
        value = _parse_digits(token)
        return ("unit", value) if value is not None else None
    if token in _HUNDRED:
        return ("hundred", 100)
    if token in _SCALES:
        return ("scale", _SCALES[token])
    if token in _UNITS:
        return ("unit", _UNITS[token])
    latin = cyrillic_to_latin(token)
    if latin in _HUNDRED:
        return ("hundred", 100)
    if latin in _SCALES:
        return ("scale", _SCALES[latin])
    if latin in _UNITS:
        return ("unit", _UNITS[latin])
    # Only multipliers take suffixes here ("mingdan", "yuzga"); a unit like "birga" means "together".
    for suffix in _UZ_SUFFIXES:
        stem = latin[: -len(suffix)]
        if latin.endswith(suffix) and stem in _SCALES:
            return ("scale", _SCALES[stem])
        if latin.endswith(suffix) and stem in _HUNDRED:
            return ("hundred", 100)
    return None


def _currency(token: str) -> str | None:
    return _CURRENCY_OF.get(token) or _CURRENCY_OF.get(cyrillic_to_latin(token))


def extract_amounts(text: str) -> list[Amount]:
    """Find every number in `text`, written as digits or words in uz, ru or en.

    "yuz ming so'm", "100 минг сум", "100,000 UZS" and "one hundred thousand soum" all give
    Amount(100000, "UZS"). "$25" gives Amount(25, "USD").
    """
    normalized = normalize_apostrophes(text).lower()
    matches = list(_TOKEN.finditer(normalized))
    # Merge "100 000" and "1 250 000" style thousand groups written with spaces.
    tokens: list[tuple[str, int, int]] = []
    merged_until = -1  # index of the last token built from merged groups
    for match in matches:
        token, start, end = match.group(), match.start(), match.end()
        if (
            tokens
            and token.isdigit()
            and len(token) == 3
            and tokens[-1][0].isdigit()
            and (len(tokens[-1][0]) <= 3 or merged_until == len(tokens) - 1)
            and normalized[tokens[-1][2] : start] == " "
        ):
            previous = tokens.pop()
            tokens.append((previous[0] + token, previous[1], end))
            merged_until = len(tokens) - 1
            continue
        tokens.append((token, start, end))

    amounts: list[Amount] = []
    i = 0
    while i < len(tokens):
        prefix_currency = _currency(tokens[i][0]) if tokens[i][0] in {"$", "€"} else None
        j = i + 1 if prefix_currency else i
        total, current, consumed, start = 0.0, 0.0, 0, None
        while j < len(tokens):
            token = tokens[j][0]
            kind = _number_value(token)
            if kind is None:
                if token in _JOINERS and consumed and j + 1 < len(tokens) and _number_value(tokens[j + 1][0]):
                    j += 1
                    continue
                break
            label, value = kind
            if consumed == 0 and label != "unit":
                if label == "hundred":
                    current = 1
                else:
                    break
            if start is None:
                start = tokens[j][1]
            if label == "unit":
                current += value
            elif label == "hundred":
                current = (current or 1) * 100
            else:
                total += (current or 1) * value
                current = 0
            consumed += 1
            j += 1
        if consumed == 0:
            i += 1
            continue
        value = total + current
        currency = prefix_currency
        end = tokens[j - 1][2]
        if currency is None and j < len(tokens):
            currency = _currency(tokens[j][0])
            if currency:
                end = tokens[j][2]
                j += 1
        span_start = tokens[i][1] if prefix_currency else start
        amounts.append(Amount(value=value, currency=currency, text=text[span_start:end]))
        i = j
    return amounts


def amount_values(text: str) -> list[float]:
    """Just the numeric values, for comparing a text with its translation."""
    return [amount.value for amount in extract_amounts(text)]


def to_usd(amount: Amount, usd_to_uzs: float, *, eur_to_usd: float = 1.08) -> float | None:
    """Convert an amount to USD at the configured rate. Unknown currencies return None."""
    if amount.currency == "USD":
        return amount.value
    if amount.currency == "UZS":
        return round(amount.value / usd_to_uzs, 2)
    if amount.currency == "EUR":
        return round(amount.value * eur_to_usd, 2)
    return None


def parse_budget_usd(text: str, usd_to_uzs: float) -> float | None:
    """The first money amount in `text`, in USD.

    Without a stated currency, big numbers (≥10,000) are read as soum and small ones as dollars.
    """
    for amount in extract_amounts(text):
        if amount.currency in {"USD", "UZS", "EUR"}:
            return to_usd(amount, usd_to_uzs)
    money_words = ("budget", "byudjet", "бюджет", "pul", "деньг", "spend")
    lowered = text.lower()
    if any(word in lowered for word in money_words):
        for amount in extract_amounts(text):
            if amount.value >= 10_000:
                return round(amount.value / usd_to_uzs, 2)
            if amount.value >= 5:
                return amount.value
    return None


_DAY_WORDS = {
    "day": 1, "days": 1, "kun": 1, "kunga": 1, "kunlik": 1, "kunlikka": 1, "день": 1,
    "дня": 1, "дней": 1, "дни": 1, "суток": 1, "сутки": 1, "tage": 1, "tag": 1, "jours": 1,
    "jour": 1, "night": 1, "nights": 1, "ночь": 1, "ночи": 1, "ночей": 1, "kecha": 1,
    "week": 7, "weeks": 7, "hafta": 7, "haftaga": 7, "неделя": 7, "неделю": 7, "недели": 7,
    "недель": 7,
}


def parse_days(text: str) -> int | None:
    """Trip length in days: "2 days", "ikki kun", "три дня", "a week" → 2, 2, 3, 7."""
    lowered = normalize_apostrophes(text).lower()
    if "weekend" in lowered or "выходные" in lowered:
        return 2
    tokens = _TOKEN.findall(lowered)
    for index, token in enumerate(tokens):
        unit = _DAY_WORDS.get(token)
        if unit is None:
            continue
        for back in (1, 2):
            if index - back < 0:
                break
            kind = _number_value(tokens[index - back])
            if kind and kind[0] == "unit" and 0 < kind[1] <= 60:
                return int(kind[1] * unit)
        if unit == 7 and index > 0 and tokens[index - 1] in {"a", "one", "bir", "одну"}:
            return 7
    return None


# --- City names -------------------------------------------------------------------------------

CITY_ALIASES: dict[str, set[str]] = {
    "Tashkent": {"tashkent", "toshkent", "ташкент", "тошкент", "taschkent", "tachkent"},
    "Samarkand": {"samarkand", "samarqand", "самарканд", "самарқанд", "samarcanda", "samarcande"},
    "Bukhara": {"bukhara", "buxoro", "бухара", "бухоро", "buchara", "boukhara"},
    "Khiva": {"khiva", "xiva", "хива", "chiwa"},
}
_CITY_OF = {alias: city for city, aliases in CITY_ALIASES.items() for alias in aliases}


def canonical_city(name: str) -> str | None:
    """'Samarqand', 'Самарканд' and 'samarkand' all give 'Samarkand'."""
    key = normalize_apostrophes(name).strip().lower()
    return _CITY_OF.get(key) or _CITY_OF.get(re.sub(r"(da|ga|ni|dan|е|у|а)$", "", key))


def find_cities(text: str) -> list[str]:
    """Supported cities mentioned in `text`, in order of first mention."""
    found: list[str] = []
    for token in _TOKEN.findall(normalize_apostrophes(text).lower()):
        city = _CITY_OF.get(token)
        if city is None:
            for alias, alias_city in _CITY_OF.items():
                if token.startswith(alias) and len(token) - len(alias) <= 4:
                    city = alias_city
                    break
        if city and city not in found:
            found.append(city)
    return found
