import httpx

from samo_ai.tools.partners import JsonPartnerSource, Partner, find_partners
from samo_ai.tools.places import MockPlaceSource, Place, SamoBackendPlaceSource, in_uzbekistan
from samo_ai.tests.conftest import run
from samo_ai.voice.cache import InMemoryCache


def place(**fields) -> Place:
    base = {"place_id": "p", "name": "P", "category": "restaurant", "lat": 41.3, "lng": 69.28}
    return Place(**{**base, **fields})


def test_uzbekistan_filter():
    assert in_uzbekistan(place())
    assert not in_uzbekistan(place(lat=43.24, lng=76.89))  # Almaty: outside the rectangle
    assert not in_uzbekistan(place(lat=42.32, lng=69.59, country="KZ"))  # Shymkent: inside it, but Kazakhstan
    assert not in_uzbekistan(place(lat=42.32, lng=69.59, country=None, address="Shymkent, Kazakhstan"))
    assert not in_uzbekistan(place(lat=38.56, lng=68.77, country=None, address="Dushanbe, Tajikistan"))


def test_mock_search_filters_country_type_price_and_radius(settings):
    source = MockPlaceSource(settings.places_fixture)
    results = run(source.search("restaurant", place_type="restaurant", limit=100))
    assert results and all(in_uzbekistan(p) for p in results)
    assert all(p.place_id != "test-outside-almaty" for p in results)
    near = run(source.search("plov", lat=39.6547, lng=66.9758, radius_m=1000, place_type="restaurant"))
    assert near and all(p.city == "Samarkand" for p in near)
    cheap = run(source.search(place_type="restaurant", max_price_uzs=50_000, limit=100))
    assert all((p.avg_price_uzs or 0) <= 50_000 for p in cheap)
    assert run(source.search(city="Khiva", limit=100))


def partner(**fields) -> Partner:
    base = {"place_id": "x", "business_name": "X", "category": "restaurant", "lat": 41.3111, "lng": 69.2797}
    return Partner(**{**base, **fields})


class ListSource:
    def __init__(self, partners):
        self.partners = partners

    def all(self):
        return self.partners


def test_partner_detour_limit():
    near = partner(place_id="near", lat=41.3150, lng=69.2797)  # ~430 m
    far = partner(place_id="far", lat=41.3250, lng=69.2797)  # ~1.5 km, beyond the 1200 m default
    tight = partner(place_id="tight", lat=41.3150, lng=69.2797, max_detour_meters=200)
    found = find_partners(ListSource([far, tight, near]), "restaurant", 41.3111, 69.2797)
    assert [p.place_id for p, _ in found] == ["near"]
    assert find_partners(ListSource([far]), "restaurant", 41.3111, 69.2797) == []


def test_partner_rules_active_category_price_and_one_only():
    a = partner(place_id="a", lat=41.3120)
    b = partner(place_id="b", lat=41.3125)
    inactive = partner(place_id="off", lat=41.3112, is_active=False)
    pricey = partner(place_id="pricey", lat=41.3113, avg_price_uzs=500_000)
    found = find_partners(ListSource([inactive, pricey, b, a]), "food", 41.3111, 69.2797, max_price_uzs=100_000)
    assert [p.place_id for p, _ in found] == ["a"]  # nearest valid one, and only one
    assert find_partners(ListSource([a]), "hotel", 41.3111, 69.2797) == []
    assert find_partners(ListSource([a]), "restaurant", 41.3111, 69.2797, exclude_categories=["restaurant"]) == []


def test_sample_partner_file_loads(settings):
    partners = JsonPartnerSource(settings.partners_file).all()
    assert any(not p.is_active for p in partners)
    assert all(p.pitch("en") for p in partners)


def test_samo_backend_source_maps_catalog():
    payload = {"items": [{
        "place_id": "6f1c2b6e-0000-0000-0000-000000000001", "destination_id": "d", "category": "restaurant",
        "name": "Real Plov", "coordinates": {"lat": 39.655, "lon": 66.975},
        "price_range": {"min_amount": "40000", "max_amount": "60000", "currency": "UZS"},
        "dishes": {"plov": {}},
    }], "next_cursor": None}
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        return httpx.Response(200, json=payload)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    source = SamoBackendPlaceSource("http://backend", InMemoryCache(), client=client)
    results = run(source.search("plov", place_type="cafe", lat=39.6547, lng=66.9758, radius_m=2000))
    assert "/api/v1/places" in seen["url"] and "category=restaurant" in seen["url"]
    assert results[0].name == "Real Plov" and results[0].avg_price_uzs == 50_000
