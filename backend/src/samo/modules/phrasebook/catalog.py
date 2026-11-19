from typing import Literal
from uuid import NAMESPACE_URL, UUID, uuid5

from pydantic import BaseModel

from samo.modules.platform.schemas import LanguageCode

CategoryCode = Literal["essentials", "directions", "food", "lodging", "shopping", "help"]
CATALOG_VERSION = 1

CATEGORY_NAMES: dict[CategoryCode, dict[LanguageCode, str]] = {
    "essentials": {"uz": "Kundalik iboralar", "ru": "Основные фразы", "en": "Essentials"},
    "directions": {"uz": "Yoʻl soʻrash", "ru": "Как пройти", "en": "Directions"},
    "food": {"uz": "Ovqatlanish", "ru": "Еда и кафе", "en": "Food and dining"},
    "lodging": {"uz": "Mehmonxona", "ru": "Гостиница", "en": "Accommodation"},
    "shopping": {"uz": "Xaridlar", "ru": "Покупки", "en": "Shopping"},
    "help": {"uz": "Yordam", "ru": "Помощь", "en": "Getting help"},
}


class Phrase(BaseModel):
    phrase_id: UUID
    category: CategoryCode
    texts: dict[LanguageCode, str]


def phrase(key: str, category: CategoryCode, *, uz: str, ru: str, en: str) -> Phrase:
    return Phrase(
        phrase_id=uuid5(NAMESPACE_URL, f"urn:samo:phrasebook:{category}:{key}"),
        category=category,
        texts={"uz": uz, "ru": ru, "en": en},
    )


PHRASES = (
    phrase("hello", "essentials", uz="Salom!", ru="Здравствуйте!", en="Hello!"),
    phrase("thanks", "essentials", uz="Rahmat!", ru="Спасибо!", en="Thank you!"),
    phrase("excuse-me", "essentials", uz="Kechirasiz.", ru="Извините.", en="Excuse me."),
    phrase(
        "repeat",
        "essentials",
        uz="Iltimos, yana bir bor ayting.",
        ru="Повторите, пожалуйста.",
        en="Please repeat that.",
    ),
    phrase(
        "station",
        "directions",
        uz="Temir yoʻl vokzali qayerda?",
        ru="Где железнодорожный вокзал?",
        en="Where is the train station?",
    ),
    phrase(
        "bus-stop",
        "directions",
        uz="Avtobus bekati qayerda?",
        ru="Где автобусная остановка?",
        en="Where is the bus stop?",
    ),
    phrase(
        "show-on-map",
        "directions",
        uz="Xaritada koʻrsatib bera olasizmi?",
        ru="Можете показать на карте?",
        en="Could you show me on the map?",
    ),
    phrase(
        "far",
        "directions",
        uz="Bu yerdan uzoqmi?",
        ru="Это далеко отсюда?",
        en="Is it far from here?",
    ),
    phrase("menu", "food", uz="Menyu, iltimos.", ru="Меню, пожалуйста.", en="The menu, please."),
    phrase("water", "food", uz="Suv, iltimos.", ru="Воды, пожалуйста.", en="Water, please."),
    phrase("bill", "food", uz="Hisob, iltimos.", ru="Счёт, пожалуйста.", en="The bill, please."),
    phrase(
        "meat",
        "food",
        uz="Bu taomda goʻsht bormi?",
        ru="В этом блюде есть мясо?",
        en="Does this dish contain meat?",
    ),
    phrase(
        "reservation",
        "lodging",
        uz="Men xona band qilganman.",
        ru="У меня забронирован номер.",
        en="I have a room reservation.",
    ),
    phrase(
        "room",
        "lodging",
        uz="Boʻsh xona bormi?",
        ru="Есть свободный номер?",
        en="Is there a room available?",
    ),
    phrase(
        "breakfast",
        "lodging",
        uz="Nonushta soat nechada?",
        ru="Во сколько завтрак?",
        en="What time is breakfast?",
    ),
    phrase(
        "wifi",
        "lodging",
        uz="Wi-Fi paroli nima?",
        ru="Какой пароль от Wi-Fi?",
        en="What is the Wi-Fi password?",
    ),
    phrase(
        "how-much",
        "shopping",
        uz="Bu qancha turadi?",
        ru="Сколько это стоит?",
        en="How much is this?",
    ),
    phrase(
        "card",
        "shopping",
        uz="Karta bilan toʻlasam boʻladimi?",
        ru="Можно оплатить картой?",
        en="Can I pay by card?",
    ),
    phrase(
        "looking",
        "shopping",
        uz="Men faqat koʻrib yuribman.",
        ru="Я просто смотрю.",
        en="I’m just looking.",
    ),
    phrase(
        "receipt", "shopping", uz="Chek, iltimos.", ru="Чек, пожалуйста.", en="A receipt, please."
    ),
    phrase("help", "help", uz="Menga yordam kerak.", ru="Мне нужна помощь.", en="I need help."),
    phrase(
        "lost", "help", uz="Men adashib qoldim.", ru="Я заблудился / заблудилась.", en="I’m lost."
    ),
    phrase(
        "pharmacy",
        "help",
        uz="Eng yaqin dorixona qayerda?",
        ru="Где ближайшая аптека?",
        en="Where is the nearest pharmacy?",
    ),
    phrase(
        "doctor", "help", uz="Menga shifokor kerak.", ru="Мне нужен врач.", en="I need a doctor."
    ),
)
