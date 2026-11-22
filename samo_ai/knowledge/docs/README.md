# Knowledge base

One Markdown file per place and language, named `<id>.<lang>.md`. A person writes and checks
every fact. The AI only reads these files; it never writes them.

```
---
id: registan            # same id for every language version of a place
name: Registan
city: Samarkand
lat: 39.6547
lng: 66.9758
lang: en
aliases: [Registon, Регистан]
sources: [https://whc.unesco.org/en/list/603]
verified: false         # set to true after a person has checked every sentence
---
## Overview
...
## History
...
## Story
Short spoken text for the GPS audio guide (2 to 4 sentences).
## Visiting
...
```

Sections are split on `## ` headings. Keep the `Story` section short: it is read aloud.
Do not put opening hours or prices here; those change and come from the place catalog.
Set `KB_REQUIRE_VERIFIED=true` before launch so unverified files are ignored.

## Where the Uzbek files come from

`<id>.uz.md` files for 150 places and 14 regions are generated from
`data_uzb_places/Samo — O'zbekiston hududlari va joylar bazasi.xlsx`:

```
python -m samo_ai.knowledge.import_xlsx "data_uzb_places/Samo — O'zbekiston hududlari va joylar bazasi.xlsx"
```

- `verified: true` only for rows whose review column says "Manba bilan tasdiqlangan" (confirmed
  with a source). The other rows stay `verified: false`.
- The workbook has no coordinates and no `Story` sections. Add `lat`/`lng` and a `Story` by hand
  after a person has checked them; the GPS guide needs both.
- Registon maydoni is skipped: `registan.uz.md` is the hand-written file for it.
- Bibixonim masjidi and Chorsu bozori (Eski shahar) share their id with the English files, so one
  place has one id in every language.
- Only Uzbek is generated. English and Russian texts for these places still need writing.
- Regenerating overwrites the `.uz.md` files. Edit a generated file only after checking it, and
  do not import the workbook again over that file.
