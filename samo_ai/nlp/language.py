"""Rule-based language detection.

Cheap and deterministic: script detection first, then stop-word scores. Short or unclear
text falls back to the previous language, as the spec asks. New languages are added by
extending `_MARKERS`; nothing else hardcodes the language list.
"""

from __future__ import annotations

import re

from samo_ai.nlp.normalize import normalize_apostrophes

_WORD = re.compile(r"[^\W\d_]+(?:'[^\W\d_]+)*", re.UNICODE)
_CYRILLIC = re.compile(r"[Ѐ-ӿ]")
_CJK = re.compile(r"[一-鿿]")
_UZ_CYRILLIC_LETTERS = set("ўқғҳЎҚҒҲ")

_MARKERS: dict[str, set[str]] = {
    "uz": {
        "salom", "assalomu", "alaykum", "rahmat", "qancha", "narx", "narxi", "necha",
        "qayerda", "qayer", "yo'q", "yaxshi", "menga", "kerak", "aka", "opa", "bering",
        "uchun", "bilan", "emas", "nima", "qanday", "juda", "bozor", "osh", "palov",
        "choy", "qimmat", "arzon", "bitta", "ikkita", "so'm", "ming", "yuz", "bormi",
        "beraman", "olaman", "siz", "sizga", "mening", "kun", "kunga", "dollar", "pul",
        "ovqat", "och", "qoldim", "tarjima", "bu", "shu", "u", "va", "ham", "endi",
        "keling", "marhamat", "chegirma", "tushiring", "to'g'ri",
    },
    "ru": set(),  # Russian is decided by script plus the absence of Uzbek Cyrillic signals.
    "en": {
        "the", "is", "are", "i", "you", "to", "and", "a", "of", "in", "for", "what",
        "where", "how", "me", "my", "can", "please", "want", "need", "near", "with",
        "this", "that", "it", "do", "have", "much", "show", "tell", "about", "hi",
        "hello", "thanks", "thank", "food", "eat", "hungry", "days", "day", "museum",
        "plan", "trip", "go", "get", "there", "here", "some", "is", "any", "now",
    },
    "de": {
        "der", "die", "das", "und", "ist", "ich", "nicht", "wo", "ein", "eine", "bitte",
        "wie", "zu", "mit", "sie", "was", "kostet", "danke", "hallo", "essen", "tage",
    },
    "fr": {
        "le", "la", "les", "et", "est", "je", "pas", "où", "un", "une", "des", "du",
        "pour", "avec", "vous", "merci", "bonjour", "combien", "manger", "jours", "c'est",
    },
}
_UZ_CYRILLIC_WORDS = {
    "салом", "ассалому", "алайкум", "раҳмат", "рахмат", "қанча", "канча", "нархи",
    "минг", "сўм", "ака", "опа", "керак", "йўқ", "яхши", "менга", "беринг", "учун",
    "билан", "эмас", "нима", "қандай", "жуда", "бозор", "ош", "палов", "чой", "қиммат",
    "арзон", "битта", "бу", "шу", "ва", "ҳам", "бор", "борми",
}


def words(text: str) -> list[str]:
    """Lowercased words with apostrophes normalized."""
    return _WORD.findall(normalize_apostrophes(text).lower())


def detect_language(text: str, fallback: str = "en") -> str:
    """Return an ISO 639-1 code for `text`, or `fallback` when the text is too short or unclear."""
    tokens = words(text)
    if not tokens:
        return fallback
    if _CJK.search(text):
        return "zh"
    cyrillic_chars = len(_CYRILLIC.findall(text))
    letters = sum(len(token) for token in tokens)
    if letters and cyrillic_chars / letters > 0.5:
        if any(ch in _UZ_CYRILLIC_LETTERS for ch in text):
            return "uz"
        uz_hits = sum(token in _UZ_CYRILLIC_WORDS for token in tokens)
        if uz_hits >= 2 or (uz_hits == 1 and len(tokens) <= 3 and fallback == "uz"):
            return "uz"
        return "ru"

    scores = {lang: sum(token in markers for token in tokens) for lang, markers in _MARKERS.items()}
    if any("o'" in token or "g'" in token for token in tokens):
        scores["uz"] += 2
    scores["uz"] += sum(1 for token in tokens if "q" in token and token not in _MARKERS["en"]) // 2
    best = max(scores, key=lambda lang: scores[lang])
    top = scores[best]
    if top == 0 or (len(tokens) <= 2 and top < 2):
        return fallback
    tied = [lang for lang, score in scores.items() if score == top]
    if len(tied) > 1:
        return fallback if fallback in tied else tied[0]
    return best
