"""
Seed reference data - Uzbekistan hotels dataset v2.

SCOPE: four tourist destinations only.
    Tashkent  (Tashkent City)
    Samarkand (Samarqand Region)
    Bukhara   (Bukhara Region)
    Khorezm   (Khiva + Urgench, Xorazm Region)

WHAT IS IN HERE AND HOW FAR TO TRUST IT
---------------------------------------
HOTELS    : names, city, type, star class, collected from public OTA listing
            index pages in Nov 2026 (see SOURCES.md).
            latitude/longitude are DELIBERATELY ABSENT - they are resolved by
            01_fetch_osm.py (OpenStreetMap) and 02_geocode_gaps.py (Nominatim).
            Never hand-type a coordinate into this file.
REVIEWS   : REVIEW_OBSERVATIONS holds real, sourced (score, count) pairs.
            The SAME hotel scores differently on different platforms - Mercure
            Bukhara Old Town sits between 8.9 and 9.4, Islambek Khiva is 6.0 on
            Expedia and 8.3 on Booking - so each observation keeps its own
            source and the build computes a count-weighted consensus rather
            than pretending one number is "the" rating.
            NO review TEXT is stored. Review prose is copyrighted by its author
            and licensed to the platform; 04_fetch_reviews.py pulls it live
            from APIs that licence it. Nothing here is invented.
PRICING   : per-class USD bands x per-city multiplier x a pinned FX rate.
            Reference bands, not quotes. Every rate row carries is_estimate=1.
LANDMARKS : anchor coordinates for the headline sights, used only to compute
            walking distance from a hotel. Re-verify with
            03_enrich_distances.py --verify-landmarks.
"""

FX = {
    "pair": "USD/UZS",
    "rate": 12023.61,
    "as_of": "2026-11-17",
    "source": "Central Bank of Uzbekistan official rate (via zamin.uz)",
    "note": "UZS strengthened for several consecutive months into late 2026. "
            "Re-check and edit before using these commercially.",
}

SNAPSHOT = {
    "sample_check_in": "2027-04-15",
    "sample_check_out": "2027-04-18",
    "nights": 3,
    "snapshot_date": "2026-11-26",
    "note": "Mid-April is high season. Shoulder-to-high season reference bands.",
}

DATA_VERSION = "2.0.0"
COUNTRY = "Uzbekistan"

# city_key: (display, uz_name, region, region_code, lat, lon, price_mult, tourism_area)
CITIES = {
    "tashkent":  ("Tashkent",  "Toshkent", "Tashkent City",    "UZ-TK", 41.2995, 69.2401, 1.15, "Tashkent"),
    "samarkand": ("Samarkand", "Samarqand", "Samarqand Region", "UZ-SA", 39.6270, 66.9750, 1.10, "Samarkand"),
    "bukhara":   ("Bukhara",   "Buxoro",   "Bukhara Region",   "UZ-BU", 39.7747, 64.4286, 0.92, "Bukhara"),
    "khiva":     ("Khiva",     "Xiva",     "Xorazm Region",    "UZ-XO", 41.3783, 60.3639, 0.85, "Khorezm"),
    "urgench":   ("Urgench",   "Urganch",  "Xorazm Region",    "UZ-XO", 41.5500, 60.6333, 0.80, "Khorezm"),
}

CITY_CODE = {"tashkent": "tas", "samarkand": "smk", "bukhara": "bhk",
             "khiva": "khv", "urgench": "ugc"}

# Headline sights, for distance_to_landmark_m. Anchors only - never a hotel
# coordinate. 03_enrich_distances.py --verify-landmarks re-resolves these
# against Nominatim and reports any that have drifted.
LANDMARKS = {
    "tashkent": [
        ("Amir Temur Square", 41.3111, 69.2797),
        ("Chorsu Bazaar", 41.3261, 69.2350),
        ("Khast Imam Complex", 41.3378, 69.2392),
    ],
    "samarkand": [
        ("Registan Square", 39.6547, 66.9758),
        ("Gur-e Amir Mausoleum", 39.6483, 66.9686),
        ("Shah-i-Zinda", 39.6628, 66.9869),
        ("Bibi-Khanym Mosque", 39.6603, 66.9794),
    ],
    "bukhara": [
        ("Po-i-Kalyan", 39.7764, 64.4147),
        ("Lyabi Hauz", 39.7742, 64.4206),
        ("Ark of Bukhara", 39.7758, 64.4097),
    ],
    "khiva": [
        ("Ichan Qala (Kalta Minor)", 41.3786, 60.3589),
        ("Islam Khoja Minaret", 41.3775, 60.3625),
    ],
    "urgench": [
        ("Urgench city centre", 41.5500, 60.6333),
    ],
}

CLASS_BANDS_USD = {5: (150, 205, 310), 4: (70, 112, 165),
                   3: (34, 56, 86), 2: (18, 29, 45)}
TYPE_BANDS_USD = {"guest_house": (20, 34, 55), "hostel": (6, 12, 20),
                  "resort": (55, 95, 160)}

TIER_THRESHOLDS = [(400_000, "budget"), (900_000, "midscale"),
                   (1_800_000, "upscale"), (float("inf"), "luxury")]

# --------------------------------------------------------------------------- #
# (name, city_key, hotel_type, hotel_class, class_source, address, amenities)
# --------------------------------------------------------------------------- #
HOTELS = [
    # ---------------------------------------------------------------- TASHKENT
    ("Hilton Tashkent City", "tashkent", "hotel", 5, "brand_standard", "", ""),
    ("Hyatt Regency Tashkent", "tashkent", "hotel", 5, "brand_standard", "Navoi Street 1A, Tashkent", ""),
    ("JW Marriott Hotel Tashkent", "tashkent", "hotel", 5, "brand_standard", "", ""),
    ("Swissotel Tashkent", "tashkent", "hotel", 5, "brand_standard", "Shakhrisabz Passage 4, Tashkent", ""),
    ("Radisson Blu Hotel, Tashkent", "tashkent", "hotel", 5, "brand_standard", "", ""),
    ("Crowne Plaza Tashkent, an IHG Hotel", "tashkent", "hotel", 5, "brand_standard", "", ""),
    ("International Hotel Tashkent", "tashkent", "hotel", 5, "ota_listing", "", ""),
    ("Wyndham Tashkent Hotel", "tashkent", "hotel", 5, "brand_standard", "Amir Temur St 7/8 c-4, Tashkent", ""),
    ("Lotte City Hotel Tashkent Palace", "tashkent", "hotel", 4, "brand_standard", "56 Buyuk Turon Str, Tashkent 100029", ""),
    ("Ramada by Wyndham Tashkent", "tashkent", "hotel", 4, "brand_standard", "1 Abdullah Kodiry St, Tashkent 100128", ""),
    ("Ramada Encore by Wyndham Tashkent", "tashkent", "hotel", 4, "brand_standard", "", ""),
    ("Hotel Uzbekistan", "tashkent", "hotel", 4, "ota_listing", "", ""),
    ("Grand Mir Hotel", "tashkent", "hotel", 4, "ota_listing", "Mirobod 2, Tashkent", "spa|indoor_swimming_pool|restaurant|breakfast"),
    ("Garnet Mir Hotel", "tashkent", "hotel", 4, "ota_listing", "", ""),
    ("Pearl Tashkent Hotel", "tashkent", "hotel", 4, "ota_listing", "Shivli 51, Tashkent", ""),
    ("City Palace Hotel", "tashkent", "hotel", 4, "ota_listing", "", ""),
    ("Bristol Hotel Tashkent", "tashkent", "hotel", 4, "ota_listing", "", ""),
    ("Shohjahon Palace", "tashkent", "hotel", 4, "ota_listing", "", ""),
    ("STYLO Residences & Suites", "tashkent", "hotel", 4, "estimated", "", ""),
    ("Miran International Hotel", "tashkent", "hotel", 4, "ota_listing", "Shakhrisabzskiy Passage 4, Tashkent 100600", ""),
    ("Simma Hotel Spa and Waterpark", "tashkent", "resort", 4, "ota_listing", "", "spa|waterpark|swimming_pool"),
    ("Hampton by Hilton Tashkent", "tashkent", "hotel", 3, "brand_standard", "Istiqbol 17, Tashkent", ""),
    ("Shodlik Palace Hotel", "tashkent", "hotel", 3, "estimated", "", ""),
    ("Grand Capital Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Golden Valley Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Star Hotel Tashkent", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Diamond Hotel Tashkent", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Shamsan Airport Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("South Hotel Tashkent", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Shosh Modern", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Europe Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Art Royal Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Orion Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Emirhan Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Milan Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Rivana Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Oscar Boutique Hotel", "tashkent", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Marwa Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Dendi Plaza Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Hotel Minor", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("City Centre Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Orient Star Hotel Tashkent", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Continental Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Art Residence Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("StayInn City Center", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Istaravshan Hotel", "tashkent", "hotel", 3, "ota_listing", "", ""),
    ("Royal Sebzor Hotel", "tashkent", "hotel", 4, "ota_listing", "", ""),
    ("Silk Road Premium Hotel", "tashkent", "hotel", 4, "ota_listing", "", ""),
    ("Panarams Tashkent Hotel, a member of Radisson Individuals", "tashkent", "hotel", 4, "brand_standard", "", ""),
    ("Holiday Inn Tashkent City by IHG", "tashkent", "hotel", 4, "brand_standard", "", "shared_lounge|terrace|bar"),
    ("Topchan Hostel", "tashkent", "hostel", 2, "estimated", "", ""),
    ("Art Hostel Tashkent", "tashkent", "hostel", 2, "estimated", "", ""),

    # --------------------------------------------------------------- SAMARKAND
    ("Hilton Samarkand Regency", "samarkand", "hotel", 5, "ota_listing", "", ""),
    ("Movenpick Samarkand", "samarkand", "hotel", 5, "ota_listing", "53 Shokhrukh Street, Samarkand 140100", "indoor_swimming_pool"),
    ("Silk Road by Minyoun Samarkand", "samarkand", "hotel", 5, "ota_listing", "", ""),
    ("Lia by Minyoun Stars of Ulugbek", "samarkand", "hotel", 5, "ota_listing", "", ""),
    ("Zarafshon Parkside Hotel", "samarkand", "hotel", 5, "ota_listing", "", ""),
    ("Hilton Garden Inn Samarkand", "samarkand", "hotel", 4, "brand_standard", "", "swimming_pool|spa|parking|wifi"),
    ("Hilton Garden Inn Samarkand Sogd", "samarkand", "hotel", 4, "brand_standard", "", ""),
    ("Savitsky Plaza", "samarkand", "hotel", 4, "ota_listing", "", ""),
    ("Registan Saroy Hotel", "samarkand", "hotel", 4, "estimated", "", ""),
    ("The Royal Hotel Samarkand", "samarkand", "hotel", 4, "ota_listing", "", ""),
    ("Sangzor Boutique Hotel", "samarkand", "boutique_hotel", 4, "ota_listing", "", ""),
    ("Grand Plaza Hotel Samarkand", "samarkand", "hotel", 4, "ota_listing", "", ""),
    ("L'Argamak Hotel", "samarkand", "hotel", 4, "ota_listing", "", ""),
    ("East Star Hotel", "samarkand", "hotel", 4, "ota_listing", "", ""),
    ("Inn Samarkand", "samarkand", "hotel", 4, "ota_listing", "", "indoor_swimming_pool|sauna|spa"),
    ("Hotel Samarkand", "samarkand", "hotel", 4, "ota_listing", "", ""),
    ("Registan Palace", "samarkand", "hotel", 4, "ota_listing", "", ""),
    ("Siab Hotel", "samarkand", "hotel", 4, "ota_listing", "", "garden|bar|wifi"),
    ("Kosh Havuz Boutique Hotel", "samarkand", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Mosaic Boutique Hotel", "samarkand", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Khan Hotel Samarkand", "samarkand", "hotel", 3, "ota_listing", "", ""),
    ("Hotel Billuri Sitora", "samarkand", "hotel", 3, "ota_listing", "", ""),
    ("Sultan Hotel Boutique", "samarkand", "boutique_hotel", 3, "ota_listing", "University Boulevard 1, Samarkand", ""),
    ("Siab Boutique Hotel", "samarkand", "boutique_hotel", 3, "ota_listing", "Rudakiy ko'chasi 254, Samarkand", ""),
    ("Karim Parkside Hotel", "samarkand", "hotel", 3, "ota_listing", "", ""),
    ("Hotel Diyora", "samarkand", "hotel", 3, "ota_listing", "", ""),
    ("Global Star Hotel", "samarkand", "hotel", 3, "ota_listing", "", ""),
    ("Shahram Plus Hotel", "samarkand", "hotel", 3, "ota_listing", "", ""),
    ("Medina Hotel Samarkand", "samarkand", "hotel", 3, "ota_listing", "", ""),
    ("Amelia Boutique Hotel", "samarkand", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Bibikhanum Hotel", "samarkand", "hotel", 3, "estimated", "", ""),
    ("Legend Hotel Samarkand", "samarkand", "hotel", 3, "estimated", "", ""),
    ("Jahongir Guest House", "samarkand", "guest_house", 0, "estimated", "", ""),
    ("Furkat Guesthouse", "samarkand", "guest_house", 0, "ota_listing", "", ""),
    ("Antica B&B", "samarkand", "guest_house", 0, "estimated", "", ""),
    ("Samarkand Crossroads", "samarkand", "guest_house", 0, "ota_listing", "", ""),

    # ----------------------------------------------------------------- BUKHARA
    ("Mercure Bukhara Old Town", "bukhara", "hotel", 4, "brand_standard", "", "spa|bar"),
    ("Wyndham Bukhara", "bukhara", "hotel", 4, "brand_standard", "Alisher Navoi 8, Bukhara", "outdoor_swimming_pool|sauna|spa|lobby_bar|fitness|garden|shared_lounge|wifi"),
    ("Hotel Malika Bukhara", "bukhara", "hotel", 4, "ota_listing", "25 Gavkushon Street, Bukhara", "playground|bar"),
    ("Sahid Zarafshon Hotel", "bukhara", "hotel", 4, "ota_listing", "", ""),
    ("Zarafshon Hotel", "bukhara", "hotel", 4, "ota_listing", "", "sauna|spa|massage_room"),
    ("Miniature Boutique Hotel", "bukhara", "boutique_hotel", 4, "ota_listing", "", ""),
    ("Alexia Suite - UNESCO Heritage List Suite Hotel", "bukhara", "boutique_hotel", 4, "ota_listing", "", "gym|parking|24h_reception"),
    ("Orient Star Varakhsha", "bukhara", "hotel", 4, "ota_listing", "", ""),
    ("Garden Plaza Bukhara", "bukhara", "hotel", 4, "ota_listing", "", ""),
    ("AL-HAYAT", "bukhara", "hotel", 3, "ota_listing", "", ""),
    ("Usman Heritage Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Komil Bukhara Boutique Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Ayub Boutique Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Boutique Hotel Minzifa", "bukhara", "boutique_hotel", 3, "ota_listing", "", "wifi|24h_reception"),
    ("Kavsar Boutique Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Shohnishin Boutique Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Hotel Volida Boutique", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Zargaron Plaza", "bukhara", "hotel", 3, "ota_listing", "", ""),
    ("Reikartz Modarixon Bukhara", "bukhara", "hotel", 3, "brand_standard", "", ""),
    ("Rayhon Hotel", "bukhara", "hotel", 3, "ota_listing", "", ""),
    ("Bukhara Baraka Boutique Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Prestige Terrace Hotel", "bukhara", "hotel", 3, "ota_listing", "", ""),
    ("Suzangaron Boutique Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Hotel Zuxritdin", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Ziyo-Baxsh Boutique Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Shaherezade Garden", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Turkman Madrasah XIX Century Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Kukaldosh Boutique Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Hotel Fatima Boutique", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Hotel Ansi Boutique W&S Terrace", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Qamar Hotel", "bukhara", "hotel", 3, "ota_listing", "", "pets_allowed"),
    ("Boutique Old City", "bukhara", "boutique_hotel", 3, "ota_listing", "", "pets_allowed"),
    ("Hotel Bukhara", "bukhara", "hotel", 3, "ota_listing", "", ""),
    ("Kavsar Hotel", "bukhara", "hotel", 3, "ota_listing", "", ""),
    ("Lyabi House Hotel", "bukhara", "boutique_hotel", 3, "estimated", "", ""),
    ("Amulet Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Eshoni Pir Boutique Hotel", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Central Asia Hotel", "bukhara", "hotel", 3, "ota_listing", "", "breakfast"),
    ("Hotel Shams", "bukhara", "hotel", 3, "ota_listing", "", ""),
    ("Amina Hotel Boutique", "bukhara", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Al-Bashir", "bukhara", "hotel", 3, "ota_listing", "", "breakfast"),
    ("Sasha & Son", "bukhara", "guest_house", 0, "estimated", "", ""),
    ("NAVO Guest House", "bukhara", "guest_house", 0, "ota_listing", "", ""),
    ("Umid Hostel", "bukhara", "hostel", 0, "ota_listing", "", "shared_lounge|air_conditioning"),
    ("Dervish Hostel", "bukhara", "hostel", 0, "ota_listing", "", ""),

    # ------------------------------------------------------- KHOREZM  (Khiva)
    ("Farovon Khiva", "khiva", "hotel", 5, "ota_listing", "", "shared_lounge|terrace|restaurant|bar|indoor_swimming_pool"),
    ("Asia Khiva", "khiva", "hotel", 4, "ota_listing", "", "spa|swimming_pool|sauna|restaurant"),
    ("Reikartz Khiva Palace", "khiva", "hotel", 4, "brand_standard", "", ""),
    ("Darvaza Boutique Hotel Khiva", "khiva", "boutique_hotel", 4, "ota_listing", "Xiva Koshona street, Kalta Minor Mahalla 75/1, Khiva", ""),
    ("Khiva Residence Hotel", "khiva", "hotel", 4, "ota_listing", "", ""),
    ("Hotel Bankir Khiva", "khiva", "hotel", 4, "ota_listing", "", ""),
    ("Anor Qal'a", "khiva", "boutique_hotel", 4, "ota_listing", "", ""),
    ("Arkanchi Hotel", "khiva", "hotel", 3, "ota_listing", "", "breakfast|wifi|terrace"),
    ("Hotel Khiva Palace", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Islambek Hotel & Travel", "khiva", "hotel", 3, "ota_listing", "", "restaurant|parking"),
    ("Islambek Khiva", "khiva", "hotel", 2, "ota_listing", "", "terrace"),
    ("Hotel BEK Khiva", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Bibihoja Hotel", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Qibla Tozabog", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Zukhro Boutique Hotel", "khiva", "boutique_hotel", 3, "ota_listing", "", "wifi|restaurant"),
    ("Khans Palace", "khiva", "hotel", 3, "ota_listing", "Pahlavon Mahmud 33, Khiva", ""),
    ("Twins Hotel Khiva", "khiva", "hotel", 3, "ota_listing", "Pakhlavon Mahmud 25, Khiva", ""),
    ("Shaherezada Boutique Hotel", "khiva", "boutique_hotel", 3, "ota_listing", "", "wifi|satellite_tv"),
    ("Khiva Siyovush Hotel", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Ulli Oy Boutique Hotel & Terrace", "khiva", "boutique_hotel", 3, "ota_listing", "", "terrace"),
    ("Nazira Boutique Hotel", "khiva", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Said Islom Khoja", "khiva", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Euro Asia Hotel in Ichan Kala", "khiva", "hotel", 3, "ota_listing", "", "wifi|restaurant|terrace|parking"),
    ("Hotel Euro-Asia", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Polvon Qori Boutique Hotel", "khiva", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Hotel Umar", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Hotel Erkin Palace", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Old Town Hotel", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Hotel New Star Khiva", "khiva", "boutique_hotel", 3, "ota_listing", "", ""),
    ("New Star Boutique Hotel - Madrasah Muhammad Mahram 1903", "khiva", "boutique_hotel", 3, "ota_listing", "", "air_conditioning"),
    ("Caravan Hotel", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Hotel Shokhjakhon", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Hotel Muso To'ra", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Oldkhiva Hotel", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Khiva Ibrohim Hotel", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Pakhlavon Hotel", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Annex Hotel Khiva", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Sarbon Hotel Khiva", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Old Street Khiva", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Hotel Byond Khiva", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Mirzaboshi Hotel", "khiva", "hotel", 3, "estimated", "", ""),
    ("Oasis al Khiva Boutique Hotel Inside Citadel", "khiva", "boutique_hotel", 3, "ota_listing", "", ""),
    ("Mahdiy Hotel", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Hotel Kuvonchoy Bonu", "khiva", "hotel", 2, "ota_listing", "", ""),
    ("Turon Khiva", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Feruzkhan Hotel", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Saroy Khiva", "khiva", "hotel", 3, "ota_listing", "", ""),
    ("Al Qal'a", "khiva", "guest_house", 0, "ota_listing", "", ""),
    ("Said-Maxsum", "khiva", "guest_house", 0, "ota_listing", "", ""),
    ("Shodlik Guest House", "khiva", "guest_house", 0, "ota_listing", "", "garden|shared_lounge|parking|24h_reception"),
    ("Oqilanur Guest House", "khiva", "guest_house", 0, "ota_listing", "", ""),
    ("Hotel Sharofat Ona", "khiva", "guest_house", 0, "ota_listing", "", ""),
    ("Khiva Rajab Ota", "khiva", "guest_house", 0, "ota_listing", "", ""),
    ("Yoqut House Family Guest House", "khiva", "guest_house", 0, "ota_listing", "", ""),
    ("Guest House Orzu", "khiva", "guest_house", 0, "ota_listing", "", ""),
    ("Meros B&B", "khiva", "guest_house", 0, "estimated", "", ""),
    ("Guest House Lali-Opa", "khiva", "guest_house", 0, "ota_listing", "", ""),
    ("Zuhra Guest House", "khiva", "guest_house", 0, "ota_listing", "", ""),
    ("Sharq Hotel Khiva", "khiva", "hotel", 2, "ota_listing", "", ""),
    ("Antalya Grand Palace", "khiva", "hotel", 2, "ota_listing", "", ""),

    # ----------------------------------------------------- KHOREZM  (Urgench)
    ("Hotel Khorezm Palace", "urgench", "hotel", 4, "estimated", "", ""),
    ("Grand Castle Hotel", "urgench", "hotel", 3, "ota_listing", "", "airport_shuttle"),
    ("Central Plaza", "urgench", "hotel", 3, "ota_listing", "", ""),
    ("Jaykhun Hotel", "urgench", "hotel", 3, "estimated", "", ""),
    ("New Minor Hotel", "urgench", "hotel", 3, "ota_listing", "", ""),
    ("Grand Vizir Hotel", "urgench", "hotel", 3, "ota_listing", "", ""),
    ("Sharq Hotel Urgench", "urgench", "hotel", 2, "ota_listing", "", ""),
]

# --------------------------------------------------------------------------- #
# REVIEW OBSERVATIONS
#
# hotel name -> [(source, score_0_10, review_count_or_None), ...]
#
# Every figure below was read off a public listing page in Nov 2026. Scores are
# normalised to a 0-10 scale. Where a source showed several figures at
# different times the most recent / largest-sample reading is used.
#
# The spread is REAL and is kept on purpose: Mercure Bukhara Old Town is 8.9 on
# one platform and 9.4 on another, Islambek Khiva is 6.0 on Expedia and 8.3 on
# Booking. The build computes a count-weighted consensus and records the spread
# so the app can show "8.9-9.4 across 3 sources" instead of a false single
# number.
#
# NO REVIEW TEXT. Review prose is the author's copyright, licensed to the
# platform. 04_fetch_reviews.py retrieves it live from APIs that licence it.
# --------------------------------------------------------------------------- #
REVIEW_OBSERVATIONS = {
    # -------------------------------------------------------------- TASHKENT
    "Hilton Tashkent City": [("trip.com", 9.1, None), ("hotels.com", 9.0, 188)],
    "Hyatt Regency Tashkent": [("priceline", 8.8, 183), ("trip.com", 9.1, None)],
    "Lotte City Hotel Tashkent Palace": [("travelmyth", 9.2, None)],
    "Wyndham Tashkent Hotel": [("travelmyth", 8.5, None), ("booking.com", 8.4, 2108)],
    "Garnet Mir Hotel": [("booking.com", 9.4, 1784)],
    "Art Residence Hotel": [("booking.com", 9.4, 2496)],
    "Diamond Hotel Tashkent": [("trip.com", 9.1, 156)],
    "Royal Sebzor Hotel": [("booking.com", 9.4, 1611)],
    "Silk Road Premium Hotel": [("booking.com", 9.5, 1535)],
    "Holiday Inn Tashkent City by IHG": [("booking.com", 9.3, 32)],

    # ------------------------------------------------------------- SAMARKAND
    "Hilton Samarkand Regency": [("expedia", 9.4, 43), ("expedia", 9.6, 19)],
    "Movenpick Samarkand": [("expedia", 8.8, None), ("expedia", 9.0, 69),
                            ("trip.com", 8.4, 46)],
    "Hilton Garden Inn Samarkand": [("expedia", 8.6, 47), ("expedia", 8.4, 41)],
    "Hilton Garden Inn Samarkand Sogd": [("expedia", 9.0, 28), ("expedia", 8.6, 18)],
    "Silk Road by Minyoun Samarkand": [("expedia", 8.6, 15)],
    "Zarafshon Parkside Hotel": [("expedia", 9.6, 28)],
    "L'Argamak Hotel": [("expedia", 9.4, 93)],
    "Siab Boutique Hotel": [("trip.com", 9.5, 94)],
    "Sultan Hotel Boutique": [("expedia", 8.8, 3)],
    "The Royal Hotel Samarkand": [("expedia", 9.0, 2)],
    "Savitsky Plaza": [("hotels.com", 8.0, 3)],
    "Khan Hotel Samarkand": [("expedia", 9.4, 33)],
    "Mosaic Boutique Hotel": [("expedia", 9.4, 40)],
    "Kosh Havuz Boutique Hotel": [("expedia", 10.0, 47)],
    "Hotel Billuri Sitora": [("expedia", 9.4, 20)],
    "Registan Palace": [("booking.com", 9.2, 188)],

    # --------------------------------------------------------------- BUKHARA
    "Mercure Bukhara Old Town": [("expedia", 9.4, 121), ("booking.com", 9.0, 1001),
                                 ("travelmyth", 8.9, None)],
    "Boutique Hotel Minzifa": [("expedia", 9.4, 131), ("booking.com", 9.4, 1120),
                               ("travelmyth", 9.1, None)],
    "Komil Bukhara Boutique Hotel": [("expedia", 8.8, 95), ("travelmyth", 9.2, None)],
    "Wyndham Bukhara": [("travelmyth", 9.0, None), ("priceline", 8.9, None)],
    "Hotel Malika Bukhara": [("expedia", 9.0, 114), ("travelmyth", 9.0, None),
                             ("trip.com", 8.1, None)],
    "Amulet Hotel": [("travelmyth", 9.6, None)],
    "Alexia Suite - UNESCO Heritage List Suite Hotel": [("hotels.com", 9.8, 52)],
    "Ayub Boutique Hotel": [("trip.com", 9.5, 4)],
    "Usman Heritage Hotel": [("trip.com", 9.6, 17)],
    "AL-HAYAT": [("booking.com", 9.5, 1468)],
    "Hotel Shams": [("travelmyth", 8.9, None)],
    "Al-Bashir": [("booking.com", 9.2, 132)],
    "Amina Hotel Boutique": [("booking.com", 9.0, 57)],

    # ----------------------------------------------------- KHOREZM  (Khiva)
    "Arkanchi Hotel": [("expedia", 9.4, 154), ("hotels.com", 9.2, 147)],
    "Islambek Hotel & Travel": [("expedia", 8.4, 39), ("hotels.com", 8.4, 31)],
    "Islambek Khiva": [("expedia", 6.0, 8), ("booking.com", 8.3, 139)],
    "Hotel BEK Khiva": [("expedia", 9.0, 2)],
    "Qibla Tozabog": [("expedia", 9.4, 15)],
    "Hotel Khiva Palace": [("expedia", 8.4, 15)],
    "Hotel Bankir Khiva": [("expedia", 9.6, 5)],
    "Euro Asia Hotel in Ichan Kala": [("expedia", 8.8, 19), ("hotels.com", 9.0, 17)],
    "Hotel Euro-Asia": [("expedia", 8.8, 16)],
    "Anor Qal'a": [("expedia", 9.2, 11)],
    "Khiva Residence Hotel": [("expedia", 8.8, 19)],
    "Farovon Khiva": [("booking.com", 9.3, 284)],
    "Zukhro Boutique Hotel": [("trip.com", 9.3, 38)],
    "Darvaza Boutique Hotel Khiva": [("trip.com", 9.2, 24)],
    "Khans Palace": [("trip.com", 9.1, 47)],
    "Twins Hotel Khiva": [("trip.com", 9.5, 4)],
    "Bibihoja Hotel": [("hotels.com", 9.2, 19)],
    "Hotel Byond Khiva": [("hotels.com", 8.6, 4)],
    "Ulli Oy Boutique Hotel & Terrace": [("hotels.com", 10.0, 2)],
    "Pakhlavon Hotel": [("expedia", 10.0, 1)],
    "Old Town Hotel": [("expedia", 10.0, 2)],
    "Hotel Kuvonchoy Bonu": [("expedia", 9.8, 9)],

    # --------------------------------------------------- KHOREZM  (Urgench)
    "Grand Castle Hotel": [("booking.com", 7.6, None)],
    "Central Plaza": [("expedia", 9.0, 2)],
}

# A score built on a handful of reviews is noise. The app should not rank a
# 10.0/1-review property above a 9.2/154-review one, so every aggregate gets a
# confidence band derived from the total sample size.
CONFIDENCE_BANDS = [
    (0, "none"),        # no observations at all
    (1, "very_low"),    # 1-9 reviews
    (10, "low"),        # 10-49
    (50, "medium"),     # 50-199
    (200, "high"),      # 200+
]

AMENITY_VOCAB = [
    ("wifi", "Wi-Fi", "internet_access=wlan"),
    ("parking", "Parking", "parking=yes"),
    ("restaurant", "Restaurant", "restaurant=yes"),
    ("bar", "Bar", "bar=yes"),
    ("lobby_bar", "Lobby bar", ""),
    ("breakfast", "Breakfast", "breakfast=yes"),
    ("swimming_pool", "Swimming pool", "swimming_pool=outdoor|indoor"),
    ("outdoor_swimming_pool", "Outdoor pool", "swimming_pool=outdoor"),
    ("indoor_swimming_pool", "Indoor pool", "swimming_pool=indoor"),
    ("waterpark", "Water park", ""),
    ("spa", "Spa", "leisure=spa"),
    ("sauna", "Sauna", "leisure=sauna"),
    ("massage_room", "Massage room", ""),
    ("fitness", "Fitness centre", "leisure=fitness_centre"),
    ("gym", "Gym", "leisure=fitness_centre"),
    ("air_conditioning", "Air conditioning", "air_conditioning=yes"),
    ("garden", "Garden", "garden=yes"),
    ("courtyard", "Courtyard", ""),
    ("terrace", "Terrace", "terrace=yes"),
    ("playground", "Playground", "leisure=playground"),
    ("airport_shuttle", "Airport shuttle", ""),
    ("free_airport_shuttle", "Free airport shuttle", ""),
    ("room_service", "Room service", ""),
    ("24h_reception", "24-hour reception", "reception=24/7"),
    ("luggage_storage", "Luggage storage", ""),
    ("currency_exchange", "Currency exchange", "amenity=bureau_de_change"),
    ("pets_allowed", "Pets allowed", "dog=yes"),
    ("shared_lounge", "Shared lounge", ""),
    ("satellite_tv", "Satellite TV", ""),
    ("laundry", "Laundry service", "laundry_service=yes"),
    ("wheelchair_accessible", "Wheelchair accessible", "wheelchair=yes"),
    ("ev_charging", "EV charging", "amenity=charging_station"),
]
