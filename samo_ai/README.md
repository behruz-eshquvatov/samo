# Samo AI core

The chatbot and voice pipeline of Samo, the voice-first travel companion for Uzbekistan.
It runs on its own and exposes one function the backend calls:

```python
async def handle_message(text: str, ctx: UserContext, history: list[dict]) -> AsyncIterator[Event]
```

The full requirements are in [docs/samo_technical_prompt.md](docs/samo_technical_prompt.md).
The assistant's persona and rules are in [prompts/system.md](prompts/system.md).

## Quick start (no keys needed)

Run from the repository root (the folder that contains `samo_ai/`). On Windows, `py -3.13` starts Python.

```bash
py -3.13 -m venv samo_ai/.venv
samo_ai/.venv/Scripts/python -m pip install -r samo_ai/requirements.txt   # macOS/Linux: samo_ai/.venv/bin/python

samo_ai/.venv/Scripts/python -m samo_ai.cli                                    # chat in the terminal
samo_ai/.venv/Scripts/python -m samo_ai.cli --mode onboarding --lat 41.3111 --lng 69.2797
samo_ai/.venv/Scripts/python -m pytest samo_ai/tests                           # 139 unit and scenario tests
samo_ai/.venv/Scripts/python -m samo_ai.eval                                   # 116 evaluation cases
samo_ai/.venv/Scripts/python -m samo_ai.knowledge.import_xlsx "data_uzb_places/<workbook>.xlsx"   # rebuild Uzbek place files (`requirements-dev.txt` adds openpyxl)
```

With no `.env` file every provider is `mock`: the LLM is a keyword-rule imitation, places come
from a sample fixture, and audio is fake bytes. This exercises every code path offline.
CLI commands: `/mode assistant|onboarding|translator`, `/lang uz`, `/loc 39.6547 66.9758`,
`/heading 90`, `/hour 21`, `/events`, `/reset`, `/quit`.

## Going live: choosing providers

Copy `.env.example` to `samo_ai/.env` and change only what you need.

| Part | Recommended (paid) | Free option | Setting |
|---|---|---|---|
| LLM | Claude Haiku 5.5 (Anthropic API) | A local model through [Ollama](https://ollama.com), e.g. `qwen3:8b` | `LLM_PROVIDER=anthropic` + `LLM_API_KEY`, or `LLM_PROVIDER=openai_compat` + `LLM_BASE_URL=http://localhost:11434/v1` |
| Routing | — | OSRM, self-hosted with free OpenStreetMap data | `ROUTING_PROVIDER=osrm` + `OSRM_WALKING_URL` / `OSRM_DRIVING_URL` |
| Places | — | The Samo backend's own catalog | `PLACES_PROVIDER=samo_backend` + `SAMO_API_URL` |
| Speech to text | Deepgram (world), Azure `uz-UZ` (Uzbek) | Whisper on Groq's free tier | `ASR_PROVIDER`, `ASR_PROVIDER_UZ`, keys |
| Text to speech | ElevenLabs (world), Azure Neural (Uzbek) | Azure's free monthly allowance | `TTS_PROVIDER`, `TTS_PROVIDER_UZ`, voices |
| Embeddings | — | Built-in `hashing`, or `BAAI/bge-m3` (needs `pip install sentence-transformers`) | `EMBEDDING_MODEL` |

**Why Claude Haiku 5.5.** The blueprint's LLM budget is about $0.015 per guest per day. At
$0.10 / $0.50 per million input / output tokens, with the fixed part of the prompt cached, Haiku
fits that budget; it streams, calls tools reliably and is fast enough for voice. Larger models cost
20–40 times more. Uzbek quality must be checked on real conversations; if Bazaar Mode translation
is not good enough, move only the translator to a larger model. The official `anthropic` SDK is
used for Claude; any OpenAI-compatible server works through `openai_compat`.

`config.py` fails at startup with a clear message when a selected provider has no key.
If the primary LLM, ASR or TTS fails, the configured `*_FALLBACK_PROVIDER` is tried once.

## Calling the core from the backend

```python
from samo_ai import handle_message, UserContext

ctx = UserContext(session_id="abc", language="en", mode="assistant",
                  lat=39.6547, lng=66.9758, local_hour=14)
history = [{"role": "user", "content": "..."}, {"role": "assistant", "content": "..."}]

async for event in handle_message("Where can I eat plov?", ctx, history):
    await websocket.send_text(event.model_dump_json())
```

The core stores nothing. The backend keeps:
- **history**: the last turns as `{"role", "content"}`. When a turn produced plans, store the
  options with it, `{"role": "assistant", "content": ..., "itinerary_options": [...]}`, so later
  edits ("keep option A but no museums") can find them.
- **profile**: merge the `fields` of each `profile` event into `ctx.profile` for the next turn.

For voice, use `VoicePipeline(engine, settings).handle_audio(audio, ctx, history)` from
`samo_ai.voice.streaming`. In Bazaar Mode, pass `lang_hint="uz"` for the vendor's microphone button.

## Event contract

Every turn starts with `mascot` and ends with exactly one `done`. All events are models in
[contract.py](contract.py) and serialize with `model_dump_json()`.

| Event | When |
|---|---|
| `mascot` | First event of the turn (`emotion: thinking`), then whenever emotion or outfit changes. `time_of_day` is `day` 06:00–17:59 Tashkent time. |
| `text_delta` | The next piece of the spoken answer. Concatenate them. |
| `places` | Place cards: honest results first, then at most one partner with `sponsored: true`. |
| `map_action` | `show_places` (with `partner_highlight_id`), `show_route` (route geometry), or `fly_to`. |
| `itinerary_options` | 2–3 plan variants with days, stops, travel minutes, estimated cost and warnings. |
| `profile` | Onboarding: the fields found so far and what is `missing`. |
| `translation` | Bazaar Mode: both texts, and `uncertain: true` if a number did not survive. |
| `error` | A friendly message in the guest's language (`asr_empty`, `provider_down`, `timeout`, `input_too_long`, `empty_input`, `refused`, `internal`). Always followed by `done`. |
| `done` | Language of the spoken text, token/TTS/ASR usage, and timings in ms. |
| `transcript`, `audio` | Voice mode only: the ASR text first, then one `audio` event per sentence (bytes as base64 in JSON). |

## How it works

```
text ─► nlp (language, numbers, route) ─► onboarding │ assistant │ translator
                                                      │
                     LLM (stream) ◄─► tools (≤5 rounds): search_places, find_partners,
                                                      get_route (OSRM), build/modify_itinerary,
                                                      get_landmark_info (RAG), get_nearby_story,
                                                      show_on_map
                                                      │
        events ◄── mascot line stripped, partner disclosure guard, place cards, map actions
```

| Folder | What is there |
|---|---|
| `chat/` | `engine.py` (the turn loop), `mascot.py`, `onboarding.py`, `translator.py`, `texts.py` |
| `llm/` | `client.py` (Anthropic, OpenAI-compatible, fallback), `mock.py` |
| `tools/` | Places with the Uzbekistan-only filter, partners, OSRM routes, itinerary planner, stories, registry; `data/` holds sample fixtures |
| `knowledge/` | `rag.py` and `docs/` (one Markdown file per place and language) |
| `nlp/` | Language detection, normalization (transliteration, spoken amounts, cities), router, bearings |
| `voice/` | ASR and TTS adapters, provider routing by language, sentence streaming, cache |
| `prompts/` | `system.md`, `translator.md`, `profile.md`, and fixed texts in `messages.json` |

Rules enforced in code, not only in the prompt: the mascot JSON line never reaches the text or
TTS; time of day, outfit, bearings and numbers are computed in code; only active partners within
their detour limit are returned, at most one per answer, and a partner named without disclosure
gets one appended; places outside Uzbekistan are dropped; tool errors go back to the model as data;
the tool loop stops after 5 rounds.

## Differences from the technical prompt

- **No Google Maps.** Routing uses OSRM. Places come from the Samo backend's catalog
  (`GET /api/v1/places`), which already holds curated data. `GOOGLE_MAPS_API_KEY` is gone.
- **LLM.** Claude Haiku 5.5 through the official `anthropic` SDK instead of Qwen 2.5 72B, which
  is outdated. The OpenAI-compatible format is still supported for other models.
- **Vector store.** In memory, not ChromaDB/FAISS: at a few hundred chunks a scan takes
  milliseconds and needs no dependency. The default embedder is built in (character n-grams);
  switch `EMBEDDING_MODEL` to a neural model when the knowledge base grows.
- **Deepgram** uses the pre-recorded REST API, since the app sends a finished utterance after
  voice detection. The streaming WebSocket can be added behind the same interface.

## Before launch

- **Knowledge base.** The workbook gives 151 places and 14 regions. Registon is covered by its hand-written
  file, so 150 places are imported: 104 are verified against a source, 46 are not, and the
  regions are not. The 7 starter documents (English and
  Russian) are also `verified: false`. A person must check the rest, add coordinates and GPS
  stories, then set `KB_REQUIRE_VERIFIED=true`. See [knowledge/docs/README.md](knowledge/docs/README.md).
- **Partners.** `tools/data/partners.json` holds sample partners; load real ones from the backend.
- **Provider details.** ASR/TTS endpoints follow the providers' public docs but were tested only
  against mocks. Verify each with a real key, and benchmark Uzbek speech on real bazaar recordings.
- **Prices.** The eval's cost report uses the `PRICE_*` settings; update them to current prices.
- **OSRM.** Run your own server with the Uzbekistan extract from Geofabrik. The public demo server
  is for testing only.
- **Run the eval** with the real LLM (`python -m samo_ai.eval`) after every prompt, model or tool change.
