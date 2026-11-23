"""Build knowledge-base Markdown files from the Samo places workbook (.xlsx).

    python -m samo_ai.knowledge.import_xlsx "../data_uzb_places/<file>.xlsx"

Sheet "Joylar" (one row per place) becomes `<id>.uz.md`, with `verified: true` only when the
workbook's review column says "Manba bilan tasdiqlangan" (confirmed with a source). Sheet
"Hududlar" (one row per region) becomes `region-<id>.uz.md`, always unverified because the sheet
has no review column. The workbook has no coordinates or audio stories, so those files carry no
`lat`/`lng` and no `Story` section; the GPS guide only uses files that have both.

Registon maydoni is skipped because `registan.uz.md` is hand-written and already covers it.
Re-running the import overwrites the generated files. Hand edits belong in the generated files
after a review, and then the workbook must not be imported again over them.
Requires `openpyxl` (install it only where you run the import).
"""

from __future__ import annotations

import argparse
import re
import sys
import unicodedata
from pathlib import Path

from samo_ai.config import PACKAGE_DIR

DOCS_DIR = PACKAGE_DIR / "knowledge" / "docs"
VERIFIED_STATUS = "Manba bilan tasdiqlangan"  # "confirmed with a source"
# Workbook rows that already have a hand-written file. They are skipped, not written twice, so
# the place keeps one checked file. Keyed by (slug, city); None matches any city.
SKIPPED_PLACES = {("registon-maydoni", None)}  # covered by registan.uz.md
# Workbook places that are the same landmark as a hand-written file in another language. They get
# that file's id, so every language version of one place shares an id.
SHARED_IDS = {
    ("bibixonim-masjidi", None): "bibi-khanym",
    ("chorsu-bozori", "Eski shahar"): "chorsu-bazaar",
}
SHARED_ALIASES = {"bibi-khanym": ["Bibi-Khanym", "Bibi-Khanim"], "chorsu-bazaar": ["Chorsu", "Чорсу"]}
# Coordinates only where the project already records them. Other places wait for real ones.
KNOWN_COORDINATES: dict[str, tuple[float, float]] = {}
PLACE_SECTIONS = [
    ("Overview", "Nimasi bilan mashhur"),
    ("History", "Qisqa tarixi"),
    ("Current", "Hozirgi holat va o'zgarishlar"),
]
REGION_SECTIONS = [
    ("Overview", "Nimasi bilan mashhur"),
    ("History", "Qiziqarli tarixi"),
    ("Current", "So'nggi yillardagi o'zgarishlar"),
    ("Food", "Mashhur taomlari"),
    ("Crafts", "Hunarmandchiligi"),
    ("Souvenirs", "Mahsulot va sovg'alar"),
]


def slugify(text: str) -> str:
    """'Hazrati Imom (Hastimom) majmuasi' -> 'hazrati-imom-hastimom-majmuasi'."""
    text = re.sub(r"['ʻʼ’`‘]", "", text)
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def _yaml_str(value: str) -> str:
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _clean(value: object) -> str:
    return " ".join(str(value).split()) if value not in (None, "") else ""


def _document(front: dict[str, str | bool | list], sections: list[tuple[str, str]]) -> str:
    lines = ["---"]
    for key, value in front.items():
        if isinstance(value, bool):
            lines.append(f"{key}: {'true' if value else 'false'}")
        elif isinstance(value, float):
            lines.append(f"{key}: {value}")
        elif isinstance(value, list):  # the workbook has no aliases or sources; keep the keys
            lines.append(f"{key}: [{', '.join(_yaml_str(v) for v in value)}]")
        else:
            lines.append(f"{key}: {_yaml_str(value)}")
    lines.append("---")
    for heading, body in sections:
        if body:
            lines.extend(["", f"## {heading}", "", body])
    return "\n".join(lines) + "\n"


def read_sheet(workbook, name: str) -> list[dict[str, str]]:
    sheet = workbook[name]
    rows = sheet.iter_rows(values_only=True)
    header = [_clean(cell) for cell in next(rows)]
    records = []
    for row in rows:
        record = {header[i]: _clean(cell) for i, cell in enumerate(row) if i < len(header)}
        if record.get(header[0]):
            records.append(record)
    return records


def build_place_docs(records: list[dict[str, str]]) -> dict[str, str]:
    documents: dict[str, str] = {}
    ids: set[str] = set()
    for record in records:
        name = record["Joy nomi"]
        base = slugify(name)
        city = record["Shahar / tuman"]
        if (base, city) in SKIPPED_PLACES or (base, None) in SKIPPED_PLACES:
            continue
        shared = SHARED_IDS.get((base, city)) or SHARED_IDS.get((base, None))
        doc_id = shared or (base if base not in ids else f"{base}-{slugify(city)}")
        if doc_id in ids:
            raise ValueError(f"duplicate place id {doc_id!r} for {name!r}")
        ids.add(doc_id)
        verified = record["Tekshiruv"] == VERIFIED_STATUS
        front: dict[str, str | bool | list] = {
            "id": doc_id,
            "name": name,
            "city": record["Shahar / tuman"],
            "region": record["Hudud"],
            "kind": record["Turi"],
            "lang": "uz",
            "aliases": SHARED_ALIASES.get(doc_id, []),
            "sources": [],
            "review": record["Tekshiruv"],
            "verified": verified,
        }
        if doc_id in KNOWN_COORDINATES:
            front["lat"], front["lng"] = KNOWN_COORDINATES[doc_id]
        sections = [(title, record.get(column, "")) for title, column in PLACE_SECTIONS]
        documents[f"{doc_id}.uz.md"] = _document(front, sections)
    return documents


def build_region_docs(records: list[dict[str, str]]) -> dict[str, str]:
    documents: dict[str, str] = {}
    for record in records:
        doc_id = f"region-{slugify(record['Hudud'])}"
        if f"{doc_id}.uz.md" in documents:
            raise ValueError(f"duplicate region id {doc_id!r}")
        front = {
            "id": doc_id,
            "name": record["Hudud"],
            "city": record["Markazi"],
            "region": record["Hudud"],
            "kind": "Hudud",
            "lang": "uz",
            "aliases": [],
            "sources": [],
            "review": "",
            "verified": False,
        }
        sections = [(title, record.get(column, "")) for title, column in REGION_SECTIONS]
        documents[f"{doc_id}.uz.md"] = _document(front, sections)
    return documents


def import_workbook(path: Path, out_dir: Path = DOCS_DIR) -> dict[str, int]:
    try:
        import openpyxl
    except ImportError as error:
        raise RuntimeError("the import needs `pip install openpyxl`") from error
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        places = build_place_docs(read_sheet(workbook, "Joylar"))
        regions = build_region_docs(read_sheet(workbook, "Hududlar"))
    finally:
        workbook.close()
    out_dir.mkdir(parents=True, exist_ok=True)
    for filename, text in {**places, **regions}.items():
        (out_dir / filename).write_text(text, encoding="utf-8")
    verified = sum(1 for text in places.values() if "verified: true" in text)
    return {"places": len(places), "verified_places": verified, "regions": len(regions)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("workbook", type=Path)
    args = parser.parse_args()
    if sys.platform == "win32":
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    counts = import_workbook(args.workbook)
    print(f"places: {counts['places']} ({counts['verified_places']} verified), regions: {counts['regions']}")
    print(f"written to {DOCS_DIR}")


if __name__ == "__main__":
    main()
