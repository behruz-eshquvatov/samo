"""Decide the path through the core (assistant, onboarding, translator) and whether the fast model is enough.

Also holds the multilingual keyword lists used to recognise place categories in free speech.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from samo_ai.contract import Mode, UserContext
from samo_ai.nlp.language import words
from samo_ai.nlp.normalize import normalize_apostrophes

# Category codes match the Samo backend (market, religious_site, restaurant, landmark, museum)
# plus a few the AI core also understands.
CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "museum": ("museum", "museums", "muzey", "muzeyga", "muzeylar", "музей", "музеи", "музеев",
               "museen", "musée", "musées"),
    "gallery": ("gallery", "galleries", "galereya", "галерея", "галереи", "galerie"),
    "restaurant": ("restaurant", "restaurants", "restoran", "ресторан", "рестораны", "food",
                   "eat", "eating", "dinner", "lunch", "plov", "palov", "osh", "ovqat", "taom",
                   "еда", "еды", "едой", "поесть", "покушать", "обед", "ужин", "плов", "essen", "manger", "hungry",
                   "голоден", "голодна", "голодный", "och", "qorni", "chaikhana", "choyxona",
                   "чайхана", "samsa", "somsa", "самса", "lagman", "lag'mon", "лагман", "manti",
                   "манты", "shashlik", "шашлык", "breakfast", "nonushta", "завтрак", "tushlik"),
    "cafe": ("cafe", "café", "cafes", "coffee", "kafe", "кафе", "кофе", "qahva"),
    "market": ("bazaar", "bazaars", "market", "markets", "bozor", "bozorga", "базар", "рынок",
               "рынки", "markt", "marché", "souvenir", "souvenirs", "suvenir", "сувенир"),
    "religious_site": ("mosque", "mosques", "masjid", "мечеть", "мечети", "madrasa",
                       "madrasah", "madrasas", "madrasalar", "медресе", "mausoleum",
                       "maqbara", "мавзолей", "shrine", "moschee", "mosquée"),
    "landmark": ("landmark", "landmarks", "monument", "monuments", "sight", "sights",
                 "architecture", "history", "historical", "obida", "obidalar", "tarixiy",
                 "достопримечательность", "достопримечательности", "памятник", "история",
                 "архитектура", "sehenswürdigkeit", "monument"),
    "park": ("park", "parks", "garden", "bog'", "парк", "сад", "jardin"),
    "hotel": ("hotel", "hotels", "hostel", "mehmonxona", "гостиница", "гостиницу", "гостиницы",
              "отель", "отели", "хостел"),
}
FOOD_CATEGORIES = {"restaurant", "cafe"}

_TRANSLATE_TRIGGERS = (
    "translate to uzbek", "translate into uzbek", "translate this to uzbek", "say in uzbek",
    "bazaar mode", "переведи на узбекский", "перевести на узбекский", "скажи по-узбекски",
    "o'zbekchaga tarjima", "o'zbek tiliga tarjima", "tarjima qil", "übersetze ins usbekische",
    "traduis en ouzbek",
)
_SMALL_TALK = {
    "hi", "hello", "hey", "thanks", "thank", "bye", "ok", "okay", "salom", "rahmat", "xayr",
    "assalomu", "alaykum", "привет", "здравствуйте", "спасибо", "пока", "hallo", "danke",
    "bonjour", "merci", "how", "are", "you", "qalaysiz", "yaxshimisiz", "как", "дела", "good",
    "morning", "evening", "great", "cool", "nice", "yes", "no", "ha", "yo'q", "да", "нет",
}
_IMMEDIATE = (
    "hungry", "now", "right now", "hozir", "och qoldim", "qornim och", "голоден", "голодна",
    "сейчас", "прямо сейчас", "jetzt", "maintenant", "j'ai faim",
)


@dataclass(frozen=True)
class Route:
    """Where a message goes and how much model it needs."""

    mode: Mode
    use_fast_model: bool
    text: str  # the message with any "translate to Uzbek" trigger removed
    immediate_need: bool


def categories_in(text: str) -> list[str]:
    """Place categories mentioned in `text`, e.g. 'no museums, more food' → ['museum', 'restaurant']."""
    tokens = set(words(text))
    lowered = normalize_apostrophes(text).lower()
    found = []
    for category, keywords in CATEGORY_KEYWORDS.items():
        if any(keyword in tokens or (" " in keyword and keyword in lowered) for keyword in keywords):
            found.append(category)
    return found


_NEGATIONS = (
    "no ", "not ", "don't", "dont", "hate", "without", "skip", "avoid", "except", "dislike",
    "kerak emas", "yoqtirmayman", "yoqmaydi", "istamayman", "siz ", "без", "не люблю", "ненавижу",
    "не надо", "не хочу", "кроме", "keine", "kein", "pas de", "sans",
)


def split_preferences(text: str) -> tuple[list[str], list[str]]:
    """(liked categories, excluded categories) from free speech.

    'I hate museums, love food' → (['restaurant'], ['museum']). Each clause is judged on its own.
    """
    likes: list[str] = []
    dislikes: list[str] = []
    for clause in re.split(r"[,.;!?]|\band\b|\bbut\b|\bva\b|\bи\b|\bно\b|\bammo\b", text, flags=re.IGNORECASE):
        lowered = " " + normalize_apostrophes(clause).lower() + " "
        target = dislikes if any(neg in lowered for neg in _NEGATIONS) else likes
        for category in categories_in(clause):
            if category not in target:
                target.append(category)
    if "museum" in dislikes and "gallery" not in dislikes:
        dislikes.append("gallery")
    return [c for c in likes if c not in dislikes], dislikes


def is_food_request(text: str) -> bool:
    return bool(FOOD_CATEGORIES & set(categories_in(text)))


def strip_translate_trigger(text: str) -> tuple[bool, str]:
    """Return (triggered, remaining text) for messages like 'Translate to Uzbek: how much is it?'."""
    lowered = normalize_apostrophes(text).lower()
    for trigger in _TRANSLATE_TRIGGERS:
        index = lowered.find(trigger)
        if index >= 0:
            remainder = text[index + len(trigger) :]
            return True, re.sub(r"^[\s:,.\-–—]+", "", remainder).strip()
    return False, text


def is_small_talk(text: str) -> bool:
    tokens = words(text)
    return bool(tokens) and len(tokens) <= 6 and all(token in _SMALL_TALK for token in tokens)


def has_immediate_need(text: str) -> bool:
    lowered = normalize_apostrophes(text).lower()
    return any(re.search(rf"(?<!\w){re.escape(phrase)}(?!\w)", lowered) for phrase in _IMMEDIATE)


def route(text: str, ctx: UserContext) -> Route:
    """Pick the path for this message. A 'translate to Uzbek' phrase switches to translator mode."""
    triggered, remainder = strip_translate_trigger(text)
    if triggered:
        return Route(mode="translator", use_fast_model=True, text=remainder, immediate_need=False)
    if ctx.mode == "translator":
        return Route(mode="translator", use_fast_model=True, text=text, immediate_need=False)
    return Route(
        mode=ctx.mode,
        use_fast_model=is_small_talk(text),
        text=text,
        immediate_need=has_immediate_need(text),
    )
