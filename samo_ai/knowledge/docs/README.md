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
