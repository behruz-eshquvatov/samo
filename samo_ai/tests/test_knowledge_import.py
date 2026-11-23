"""The workbook importer turns sheet rows into knowledge files the RAG loader accepts."""

import pytest

from samo_ai.knowledge.import_xlsx import build_place_docs, build_region_docs, slugify
from samo_ai.knowledge.rag import parse_doc

PLACE = {
    "Hudud": "Samarqand viloyati", "Shahar / tuman": "Samarqand", "Joy nomi": "Registon maydoni",
    "Turi": "Yodgorlik", "Nimasi bilan mashhur": "Uchta madrasa.", "Qisqa tarixi": "",
    "Hozirgi holat va o'zgarishlar": "Yangilangan.", "Tekshiruv": "Manba bilan tasdiqlangan",
}


def test_slugify_handles_uzbek_apostrophes_and_brackets():
    assert slugify("Hazrati Imom (Hastimom) majmuasi") == "hazrati-imom-hastimom-majmuasi"
    assert slugify("O'zbekiston sahrosi") == "ozbekiston-sahrosi"


def test_registon_is_left_to_its_hand_written_file():
    assert "registan.uz.md" not in build_place_docs([PLACE])


def test_shared_ids_keep_one_place_under_one_id():
    chorsu = dict(PLACE, **{"Joy nomi": "Chorsu bozori", "Shahar / tuman": "Eski shahar"})
    assert "chorsu-bazaar.uz.md" in build_place_docs([chorsu])


def test_only_source_confirmed_rows_are_verified_and_empty_sections_are_dropped(tmp_path):
    other = dict(PLACE, **{"Joy nomi": "Ark", "Shahar / tuman": "Buxoro", "Tekshiruv": "Tekshirish kerak"})
    docs = build_place_docs([PLACE, other])
    path = tmp_path / "ark.uz.md"
    path.write_text(docs["ark.uz.md"], encoding="utf-8")
    parsed = parse_doc(path)
    assert parsed.verified is False and parsed.lat is None and parsed.lng is None
    assert "History" not in parsed.sections and parsed.sections["Overview"] == "Uchta madrasa."


def test_same_name_in_two_places_gets_distinct_ids():
    docs = build_place_docs([dict(PLACE, **{"Joy nomi": "Ark"}), dict(PLACE, **{"Joy nomi": "Ark", "Shahar / tuman": "Buxoro"})])
    assert set(docs) == {"ark.uz.md", "ark-buxoro.uz.md"}


def test_three_identical_rows_are_rejected():
    row = dict(PLACE, **{"Joy nomi": "Ark"})
    with pytest.raises(ValueError):
        build_place_docs([row, row, row])


def test_regions_are_unverified_and_keep_all_sections():
    region = {"Hudud": "Xorazm viloyati", "Markazi": "Urganch", "Nimasi bilan mashhur": "Xiva.",
              "Qiziqarli tarixi": "Qadim.", "So'nggi yillardagi o'zgarishlar": "", "Mashhur taomlari": "Osh.",
              "Hunarmandchiligi": "", "Mahsulot va sovg'alar": "Gilam."}
    text = build_region_docs([region])["region-xorazm-viloyati.uz.md"]
    assert "verified: false" in text and "## Food" in text and "## Souvenirs" in text
    assert "## Crafts" not in text
