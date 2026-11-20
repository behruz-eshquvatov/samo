# Samo — Backend Architecture & API Engineering Blueprint

**Status:** proposed technical specification (v1.0), ready for team review; **date:** 2026-11-19  
**Audience:** backend developer, technical lead, mobile/web developers, product designer, QA  
**Product:** Samo — anonymous, AI-assisted travel companion in Uzbekistan  
**Backend decision:** **FastAPI modular monolith** + a background worker; PostgreSQL/PostGIS; external AI, routing and content provider adapters.

> **Scope/traceability:** This document reconciles the supplied *Safar Complete Product & Technical Blueprint*, the Russian *Safar AI* spec, the uploaded Samo screen boards (onboarding, Explore, Route, Bazaar, admin, partner, budget, offline, voice, errors) and the **newer conversation requirements**. Latest conversation decisions override the old Safar two-mascot/Kun-Oy and tourist-profile assumptions. Proposed technical choices below are **design recommendations**, not existing implementation or verified available third-party APIs.

## Executive decisions (read this first)

1. **No tourist sign-up** (no email/password) for MVP. The app provides a guest credential invisibly, saves a local trip cache, and sends a minimal anonymous working copy of the active plan to FastAPI. Partner and admin users **do** need real accounts and authorization.
2. **The trip is the core aggregate**: multiple destinations, day schedules, intercity and intra-city transport, accommodation, budget, activity stops, optional reservations/links, progress and revisions. A generated itinerary is a proposal, never a booking.
3. **LLM is an interface, not the system of record.** It parses intents and generates helpful text. Typed services, verified provider data and deterministic constraints calculate feasibility, times and costs. No invented fares, availability, opening hours or directions.
4. **Text-first MVP**, add turn-based EN/RU/UZ translation, then streaming speech and audio guide. Samo owl animations, OS permissions, wake-word and local GPS triggers belong primarily to React Native, not HTTP endpoints.
5. **One database, clear module ownership, an async worker and a WebSocket gateway**. Avoid early microservices, Kafka, Kubernetes, a vector DB or a complex agent framework.
6. **Sponsored discovery must be transparent.** Verified, user-appropriate organic places first; sponsored offers are explicitly flagged and cannot override exclusions or safety/quality rules.
7. The **travel data integrations are the main technical risk**, especially Uzbekistan train/bus schedules, real fares, hotel availability, menu prices and the licensing of third-party place data. Assess provider access before promising real-time results.

### Exact HTTP route count in this proposed contract

The following inventory enumerates **every proposed business REST route**, rather than guessing a number. A method + path pair is counted once. Status stages: **P0** = core MVP, **P1** = next release, **P2** = commercial/advanced. Routes are grouped by owning domain, not by mobile screen.

| API surface | Count |
|---|---:|
| Proposed business REST endpoints (`/api/v1`) | **116** |
| **P0** core endpoints | **40** |
| **P1** follow-on endpoints | **47** |
| **P2** later endpoints | **29** |
| Assistant WebSocket (`/ws/v1/assistant`) | **1** |
| External billing webhook (`/webhooks/v1/payments/{provider}`) | **1** (optional P2) |
| Operational HTTP (`/health/live`, `/health/ready`) | **2** (not counted as business REST) |
| **Total explicitly proposed HTTP methods, including webhook + health** | **119** |

*`GET /docs` and `GET /openapi.json` are framework-generated developer interfaces, not business endpoints; secure or disable them in production. The webhook path is outside `/api/v1` by design. The route count is a planned scope, not a measure of code complexity or a requirement to build every route.*

### Domain-count audit

| Category / owner | P0 | P1 | P2 | Total |
|---|---:|---:|---:|---:|
| 01 Platform and localization | 4 | 0 | 0 | **4** |
| 02 Guest sessions and onboarding | 6 | 1 | 0 | **7** |
| 03 Places, food and discovery | 5 | 4 | 1 | **10** |
| 04 Transport and routing | 4 | 3 | 1 | **8** |
| 05 Accommodation | 2 | 1 | 2 | **5** |
| 06 Guided day trips and excursions | 0 | 3 | 0 | **3** |
| 07 Planning, trips and replanning | 11 | 8 | 0 | **19** |
| 08 Budget and expenses | 2 | 5 | 0 | **7** |
| 09 Assistant and conversations | 1 | 3 | 0 | **4** |
| 10 Translation and phrasebook | 1 | 3 | 0 | **4** |
| 11 Location guide and offline assets | 2 | 5 | 0 | **7** |
| 12 Saved places sync (optional) | 0 | 0 | 3 | **3** |
| 13 Devices and notifications | 0 | 5 | 0 | **5** |
| 14 Partner portal | 0 | 0 | 13 | **13** |
| 15 Admin and content operations | 2 | 6 | 7 | **15** |
| 16 Partner billing | 0 | 0 | 2 | **2** |
| **TOTAL** | **40** | **47** | **29** | **116** |

## 1. What the backend owns — and what it does not

| Component | Owned responsibilities | Explicitly **not** owned |
|---|---|---|
| Mobile (React Native / Expo dev build) | UI, permissions dialogs, local SQL storage, microphone capture, Rive mascot, background/foreground GPS lifecycle, local geofence trigger, audio playback, offline files, push token | Authoritative itinerary validation, partner verification, AI provider secrets |
| FastAPI public application | Guest tokens, query APIs, validated itinerary CRUD/revision, typed assistant tools, recommendation ranking, admin and partner API, provider access control | Frame-by-frame animation, OS permissions, GPS collection without consent |
| Background worker | Plan generation, scheduled reminders, catalog imports, currency/reference refresh, guide-audio generation, deferred analytics | Immediate WebSocket audio chunk latency path |
| PostgreSQL + PostGIS | Canonical places, schedules/transport references, trip versions, minimal anonymous state, partner offers, auditable source freshness | Raw high-frequency GPS trail or indefinite unconsented raw voice storage |
| Redis (add when needed) | Queue/broker, short-lived job/voice state, rate limiting, bounded cache | Primary database for authoritative trips |
| Object storage + CDN | Licensed photos, pre-generated guide audio, offline pack artifacts, GLB models | API tokens and private user messages in public buckets |
| Partner/Admin web | Partner venue editing, offers, review work queues, business analytics | Self-granting admin rights |

**An anonymous identity is still an identity.** Protect it with short-lived bearer tokens and rotating refresh credentials; secure-store the refresh credential. If uninstalled or the device is lost, there is no cross-device recovery without adding optional account linking. A strictly device-only storage alternative exists, but then each planning request must upload sufficient context and notification/sync capabilities shrink substantially.

**Data-minimizing default:** nickname and language on-device; server stores guest ID and minimum active-trip context/plan for work continuity, with expiry and deletion. Don't create public tourist profile pages or demand a password. A user's preferred restaurant types are trip preference signals, not an excuse to retain all transcripts.

## 2. System architecture

```mermaid
flowchart TB
  subgraph Clients[Clients]
    Mobile[React Native + Expo / SQLite / Rive / GPS]
    Web[Next.js / Partner / Admin]
  end
  Mobile -->|REST / API v1| API[FastAPI modular monolith]
  Mobile <-->|WSS audio + typed events| Voice[Voice Gateway inside FastAPI]
  Web -->|REST / API v1| API
  API --> Auth[Guest + Staff auth]
  API --> Domain[Domain application services]
  Voice --> Tools[Assistant tool dispatcher]
  Tools --> Domain
  Domain --> PG[(PostgreSQL + PostGIS)]
  API --> PG
  API --> Cache[(Redis / optional)]
  API -->|enqueue| Worker[Separate job worker]
  Worker --> PG
  Worker --> Sources[External provider adapters]
  Domain --> Sources
  Voice --> Sources
  Worker --> Obj[(S3/R2 object storage)]
  Mobile -->|asset download| Obj
```

**Deployability:** one container/process class for REST+WebSocket API, one worker process, one PostgreSQL, optional Redis and object storage. Scaling the voice gateway separately later is permitted by the module boundary, not required now. Run websocket load tests before deciding worker count, memory limits or need for a separate service.

### Preferred backend toolkit

- Python (supported maintained release), **FastAPI**, Pydantic v2, SQLAlchemy 2 async, `psycopg` 3, Alembic, GeoAlchemy2/PostGIS, HTTPX.
- `uv` for environments, Ruff + Pyright (or mypy), pytest / pytest-asyncio, HTTPX `AsyncClient`, factory-based fixtures, Testcontainers or isolated PostgreSQL with PostGIS for integration tests.
- Background tasks: Dramatiq + Redis when retryable jobs are needed (or another documented job system with dead-letter/retry support). Don't use FastAPI's in-process `BackgroundTasks` for durable trip-generation jobs.
- Provider SDKs where stable; wrap them in owned `Protocol` interfaces and normalized domain types. Prefer provider-neutral application services over direct vendor imports in routers.
- OpenAPI-generated TS API client; CI checks that generated contract and backend schema stay compatible.
- Observability: JSON logs with correlation IDs, Sentry, OpenTelemetry tracing, Prometheus-style request metrics, AI usage counters; never log microphone audio, exact location or full prompts by default.

### Domain boundary design

A domain is a **package**, not another server. The `planning` package owns orchestration of itinerary construction; `trips` owns persisted trip aggregates and revisions. `transport` owns transport provider normalization; `places` owns POI integrity; `recommendations` owns ranking/sponsorship logic. Shared low-level database utilities are infrastructure—not shared mutable business logic.

Use **Router -> Pydantic schema -> application service -> repository/provider port -> adapter** as the ordinary call chain. Put invariants in domain services. Thin routers only authenticate, validate, call use cases and serialize. Do not call one FastAPI route from another route or from the LLM; call the underlying service instead.

## 3. Full HTTP endpoint inventory (all method + path pairs)

**Notation:** Paths are relative to `/api/v1`; `P0/P1/P2` define launch phase. `Public` means accessible without a guest session, while rate-limited; `Guest` means anonymous authenticated visitor; `Partner` and `Admin` require staff identity with role **and resource membership**. `P0` flags the *scope of a feature-complete initial release*, not what a two-day prototype can deliver.

### 01 Platform and localization — 4 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/config` | P0 | Public | Supported capabilities, app minimum versions, public feature flags (no secrets). |
| `GET` | `/languages` | P0 | Public | Supported locales: uz, ru, en and fallback rules. |
| `GET` | `/destinations` | P0 | Public | Cities and regions covered by Samo. |
| `GET` | `/destinations/{destination_id}` | P0 | Public | Destination details and data coverage. |

### 02 Guest sessions and onboarding — 7 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `POST` | `/guest-sessions` | P0 | Public | Create anonymous guest credentials and session. |
| `POST` | `/guest-sessions/refresh` | P0 | Guest | Exchange valid rotating refresh credential for new access token; does not require unexpired access token. |
| `GET` | `/guest-sessions/current` | P0 | Guest | Recover session metadata and server sync status. |
| `DELETE` | `/guest-sessions/current` | P0 | Guest | Revoke guest session and request deletion of retained tourist data. |
| `GET` | `/onboarding` | P0 | Guest | Read trip context saved for this guest, if any. |
| `PUT` | `/onboarding` | P0 | Guest | Save language, nickname, country, purpose, stay, dates, budget and explicit constraints. |
| `PUT` | `/consents` | P1 | Guest | Manage server-side opt-ins for personalization, analytics and notifications (not OS permissions). |

### 03 Places, food and discovery — 10 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/place-categories` | P0 | Public | Category and filter taxonomy. |
| `GET` | `/places` | P0 | Public | Paginated filtered search: city, category, dish, accessibility, price. |
| `GET` | `/places/nearby` | P0 | Guest | PostGIS radius search around consented coordinates. |
| `GET` | `/places/{place_id}` | P0 | Public | Full place details, hours, provenance and quality flags. |
| `GET` | `/places/{place_id}/menu` | P1 | Public | Dishes, dietary tags, verified prices and last-checked time. |
| `GET` | `/places/{place_id}/offers` | P2 | Public | Verified promotions with sponsorship disclosure. |
| `GET` | `/places/{place_id}/photos` | P1 | Public | Licensed media links and credits. |
| `GET` | `/places/{place_id}/similar` | P1 | Guest | Alternatives matching category and preference constraints. |
| `GET` | `/recommendations` | P0 | Guest | Personalized and context-aware ranked place suggestions. |
| `POST` | `/recommendation-events` | P1 | Guest | Optional minimized interaction events with consent. |

### 04 Transport and routing — 8 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/transport/modes` | P0 | Public | Supported modes and coverage by city/corridor. |
| `GET` | `/transport/stations` | P1 | Public | Find train/bus/airport terminals and stops. |
| `GET` | `/transport/stations/{station_id}` | P1 | Public | Station information and coordinates. |
| `GET` | `/transport/search` | P0 | Guest | Intercity options by origin, destination, date, mode, filters. |
| `GET` | `/transport/departures` | P1 | Guest | Published departures and observed live status when sourced. |
| `GET` | `/transport/options/{option_id}` | P0 | Guest | One option: legs, schedule, fare estimate, availability provenance. |
| `GET` | `/routes/directions` | P0 | Guest | Walking/driving route polyline, duration and distance. |
| `GET` | `/transport/disruptions` | P2 | Guest | Operator-reported disruptions when reliable feeds exist. |

### 05 Accommodation — 5 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/stays` | P0 | Guest | Accommodation search by destination, nights, budget, attributes. |
| `GET` | `/stays/nearby` | P1 | Guest | Nearby stays for an active location. |
| `GET` | `/stays/{stay_id}` | P0 | Guest | Verified description, location, amenities, price provenance. |
| `GET` | `/stays/{stay_id}/offers` | P2 | Guest | Licensed provider/partner offers and booking links. |
| `GET` | `/stays/{stay_id}/availability` | P2 | Guest | Live availability only if a contracted provider actually supports it. |

### 06 Guided day trips and excursions — 3 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/experiences` | P1 | Guest | Browse verified day trips and tours outside the city. |
| `GET` | `/experiences/{experience_id}` | P1 | Guest | Experience itinerary, duration, inclusions and approximate price. |
| `GET` | `/experiences/{experience_id}/providers` | P1 | Guest | Verified operator options and external booking/referral links; availability not assumed. |

### 07 Planning, trips and replanning — 19 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `POST` | `/plan-requests` | P0 | Guest | Create asynchronous generation job for three trip variants. |
| `GET` | `/plan-requests/{request_id}` | P0 | Guest | Poll planning job state, progress, errors, expiration. |
| `GET` | `/plan-requests/{request_id}/options` | P0 | Guest | Get validated planning alternatives and warnings. |
| `POST` | `/trips` | P0 | Guest | Commit chosen plan option using preview token and idempotency key. |
| `GET` | `/trips` | P0 | Guest | List guest trips (or one active trip in MVP). |
| `GET` | `/trips/{trip_id}` | P0 | Guest | Complete versioned itinerary with stays, legs, stops and costs. |
| `PATCH` | `/trips/{trip_id}` | P1 | Guest | Update editable trip metadata/constraints, not silent recomputation. |
| `DELETE` | `/trips/{trip_id}` | P1 | Guest | Delete trip and owned related records. |
| `GET` | `/trips/{trip_id}/timeline` | P0 | Guest | Daily timeline optimized for My Route screen. |
| `POST` | `/trips/{trip_id}/replans` | P0 | Guest | Produce a non-destructive replan proposal with reason/constraints. |
| `GET` | `/trips/{trip_id}/replans/{replan_id}` | P0 | Guest | Check revision job and inspect full diff/cost changes. |
| `POST` | `/trips/{trip_id}/replans/{replan_id}/apply` | P0 | Guest | Apply selected replan atomically after version check. |
| `POST` | `/trips/{trip_id}/delay-reports` | P1 | Guest | Report lateness and request an impact assessment. |
| `POST` | `/trips/{trip_id}/stops` | P1 | Guest | Add optional activity/stop with feasibility check. |
| `PATCH` | `/trips/{trip_id}/stops/{stop_id}` | P0 | Guest | Mark completed/skipped or change permitted stop details. |
| `DELETE` | `/trips/{trip_id}/stops/{stop_id}` | P1 | Guest | Remove a flexible stop and preserve revision history. |
| `GET` | `/trips/{trip_id}/briefing` | P1 | Guest | Generate/read the day briefing, with data freshness and travel warnings. |
| `POST` | `/trips/{trip_id}/complete` | P1 | Guest | Mark trip complete and freeze eligible aggregate metrics. |
| `GET` | `/trips/{trip_id}/summary` | P1 | Guest | Trip-end summary: stops, distance, spending and optional feedback. |

### 08 Budget and expenses — 7 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/trips/{trip_id}/budget` | P0 | Guest | Budget totals by currency and category: planned vs actual. |
| `PUT` | `/trips/{trip_id}/budget` | P0 | Guest | Replace budget amount, currency and optional category caps. |
| `GET` | `/trips/{trip_id}/budget/forecast` | P1 | Guest | Forecast overspend after plan/expense changes. |
| `GET` | `/trips/{trip_id}/expenses` | P1 | Guest | Expense history with pagination. |
| `POST` | `/trips/{trip_id}/expenses` | P1 | Guest | Record voice/touch expense with idempotency key. |
| `PATCH` | `/trips/{trip_id}/expenses/{expense_id}` | P1 | Guest | Correct an expense. |
| `DELETE` | `/trips/{trip_id}/expenses/{expense_id}` | P1 | Guest | Delete an erroneous expense. |

### 09 Assistant and conversations — 4 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `POST` | `/assistant/messages` | P0 | Guest | Text turn; validated internal tools; response and safe UI actions. |
| `GET` | `/assistant/conversations` | P1 | Guest | List retained conversations when guest opts in. |
| `GET` | `/assistant/conversations/{conversation_id}` | P1 | Guest | Get consented, bounded conversation history. |
| `DELETE` | `/assistant/conversations/{conversation_id}` | P1 | Guest | Delete stored conversation and summaries. |

### 10 Translation and phrasebook — 4 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `POST` | `/translations/turns` | P0 | Guest | Turn-based text/audio translation with optional TTS asset. |
| `GET` | `/phrasebook/categories` | P1 | Public | Published phrasebook categories. |
| `GET` | `/phrasebook` | P1 | Public | Localized downloadable phrase list. |
| `POST` | `/translations/feedback` | P1 | Guest | Report corrected translation without requiring audio storage. |

### 11 Location guide and offline assets — 7 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/guides/nearby` | P0 | Guest | Nearby audio/text guide triggers for active tour. |
| `GET` | `/guides/{guide_id}` | P0 | Public | Verified multilingual historical story and geofence metadata. |
| `GET` | `/guides/{guide_id}/audio` | P1 | Guest | Signed CDN URL for optional pre-generated narration. |
| `GET` | `/guides/{guide_id}/related` | P1 | Public | Related verified nearby guide stories. |
| `POST` | `/guides/{guide_id}/feedback` | P1 | Guest | Report inaccurate story or location trigger. |
| `GET` | `/offline/packs` | P1 | Public | Available offline content by destination, version, and size. |
| `GET` | `/offline/packs/{pack_id}/manifest` | P1 | Guest | Checksums and signed asset URLs for resumable download. |

### 12 Saved places sync (optional) — 3 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/saved-places` | P2 | Guest | Cloud sync for bookmarks; local SQLite works without this. |
| `POST` | `/saved-places` | P2 | Guest | Sync newly saved place. |
| `DELETE` | `/saved-places/{place_id}` | P2 | Guest | Remove synced place. |

### 13 Devices and notifications — 5 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `POST` | `/devices` | P1 | Guest | Register push token and capability metadata. |
| `DELETE` | `/devices/{device_id}` | P1 | Guest | Unregister push token. |
| `PUT` | `/notification-preferences` | P1 | Guest | Set briefings/reminders and quiet hours. |
| `GET` | `/notifications` | P1 | Guest | List generated in-app notifications. |
| `PATCH` | `/notifications/{notification_id}` | P1 | Guest | Mark read/seen. |

### 14 Partner portal — 13 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/partner/me` | P2 | Partner | Authenticated staff identity and business memberships. |
| `GET` | `/partner/venues` | P2 | Partner | List venues accessible to staff member. |
| `GET` | `/partner/venues/{venue_id}` | P2 | Partner | Get one owned venue and verification status. |
| `PATCH` | `/partner/venues/{venue_id}` | P2 | Partner | Propose venue detail changes subject to verification. |
| `GET` | `/partner/venues/{venue_id}/offers` | P2 | Partner | List promotions and publishing state. |
| `POST` | `/partner/venues/{venue_id}/offers` | P2 | Partner | Submit new promotion for review. |
| `PATCH` | `/partner/offers/{offer_id}` | P2 | Partner | Edit promotion where authorized. |
| `DELETE` | `/partner/offers/{offer_id}` | P2 | Partner | Deactivate/remove promotion. |
| `GET` | `/partner/venues/{venue_id}/menu` | P2 | Partner | View venue menu and translations. |
| `PUT` | `/partner/venues/{venue_id}/menu` | P2 | Partner | Upsert menu with review and provenance metadata. |
| `GET` | `/partner/venues/{venue_id}/analytics` | P2 | Partner | Aggregated impressions/referrals and attributed conversions. |
| `GET` | `/partner/venues/{venue_id}/subscription` | P2 | Partner | Billing plan and subscription status. |
| `POST` | `/partner/venues/{venue_id}/subscription-checkouts` | P2 | Partner | Start hosted checkout; never handle card numbers. |

### 15 Admin and content operations — 15 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/admin/overview` | P2 | Admin | Operational overview and aggregate KPIs. |
| `GET` | `/admin/partners` | P2 | Admin | Partner applications and moderation queue. |
| `PATCH` | `/admin/partners/{partner_id}` | P2 | Admin | Approve/suspend partner with audit entry. |
| `GET` | `/admin/places` | P1 | Admin | Catalog search incl. unpublished/flagged items. |
| `POST` | `/admin/places` | P0 | Admin | Create curated POI; initially may be CLI/import only. |
| `PATCH` | `/admin/places/{place_id}` | P1 | Admin | Update approved POI with audit trail. |
| `POST` | `/admin/place-imports` | P1 | Admin | Start idempotent ingestion job for a licensed dataset. |
| `GET` | `/admin/place-imports/{job_id}` | P1 | Admin | Get import progress/errors and deduplication report. |
| `GET` | `/admin/guides` | P1 | Admin | List verified/unverified historical guide content. |
| `POST` | `/admin/guides` | P0 | Admin | Create verified historical story and source citations. |
| `PATCH` | `/admin/guides/{guide_id}` | P1 | Admin | Edit/publish story with versioned audit trail. |
| `GET` | `/admin/translation-feedback` | P2 | Admin | QA queue for reported mistranslations. |
| `GET` | `/admin/usage` | P2 | Admin | AI costs, routing usage and error/latency metrics. |
| `GET` | `/admin/audit-logs` | P2 | Admin | Search access/moderation/billing audit events. |
| `GET` | `/admin/content-review-queue` | P2 | Admin | Review unverified partner claims and submitted content. |

### 16 Partner billing — 2 endpoints

| Method | Path | Stage | Access | Purpose |
|---|---|---|---|---|
| `GET` | `/partner/billing/invoices` | P2 | Partner | List authorized invoice metadata and receipts. |
| `POST` | `/partner/billing/portal-sessions` | P2 | Partner | Open hosted subscription-management portal. |

### Non-REST routes, counted separately

| Type | Route | Phase | Contract |
|---|---|---|---|
| WebSocket | `WS /ws/v1/assistant` | P1 for live voice; **text chat already P0** | Authenticated by guest token; control events + bounded binary audio; cancel/interruption/reconnect |
| Webhook | `POST /webhooks/v1/payments/{provider}` | P2 | Verify exact provider signature, timestamp, delivery ID; idempotently update subscription ledger |
| Ops | `GET /health/live` | P0 | Process liveness; no private detail |
| Ops | `GET /health/ready` | P0 | Dependency readiness; restrict sensitive diagnostics |

REST routes for `trip-plans` must not be conflated with on-the-map navigation routes. A `plan_request` is a *job*, an `option` is a *proposal*, a `trip` is a *confirmed travel plan*, a `route` is a *direction geometry*, and a `booking` would be a distinct future commercial contract (not in scope).

### Things intentionally **not** exposed as HTTP endpoints

- No `/signup`, `/login/password`, `/reset-password` for tourists; no public profile or timeline of a user.
- No backend `/ask-microphone-permission` or `/wake-word` endpoint: mobile OS/SDK handles these.
- No `/mascot/poke` or `/mascot/mouth-open`: a local Rive state machine handles them without network round trips.
- No `POST /gps/coordinates` on every movement. Compute nearby geofence triggers on device from limited downloaded story metadata; fetch updated content periodically.
- No `POST /llm/function-call`: LLM tools are private, authenticated *application service calls* validated server-side.
- No `POST /book-train`, `POST /book-room`, `POST /pay-tourist`: booking integrations need real commercial agreements; until then show traceable external referral links.
- No perpetual, raw audio or precise GPS event ingestion by default.

## 4. Shared API contract conventions

**Versioning:** `/api/v1` stays stable; incompatible changes require `/api/v2` or an explicit migration. Use stable IDs as UUIDs, not human-readable names. Validate UUID ownership and use opaque, unpredictable guest credentials. Implement pagination and max search radius for list/geo endpoints. Default list pagination is a bounded `limit` + opaque `next_cursor`, with stable sorting.

**Request context:** `Authorization: Bearer <short-lived-token>` (except refresh, which uses a rotating refresh credential), `X-Request-ID` optional client-provided trace identifier (validated; server creates when missing), `Idempotency-Key` mandatory for mutation jobs, expense creation, checkout and application of a replan. Avoid using guest IDs as authentication secrets or passing tokens in URL query strings.

**Response:** date-time ISO 8601 with time-zone offset or UTC; local departure times also include IANA time zone (e.g. `Asia/Tashkent`) and origin service date. `Money = { amount: "35000.00", currency: "UZS" }` with decimal strings; persist original money and conversion source/date. Coordinates are WGS84: `{lat, lon}`; API distance in meters, duration in minutes or seconds (field name must state units). Never treat unknown cost as zero.

**Provenance (critical):** every schedule/rate/hours/restaurant menu fact returns `{source, source_id?, retrieved_at, valid_for?, confidence, data_status}` or similar. At minimum `data_status ∈ {verified, published_schedule, estimated, stale, unknown}`; availability requires confirmed integration and explicit current check. A merchant claim is `merchant_submitted` until approved. Distinguish `scheduled` vs `predicted` vs `bookable`.

**Standard errors:** RFC 9457-like problem detail with `type`, `title`, `status`, `code`, `detail`, `request_id`, optional `field_errors`. Do not leak internal prompts or provider secrets. Standardize 400 malformed filters, 401 missing/expired auth, 403 role/ownership, 404 not found (including unauthorized resource existence), 409 version conflict, 422 schema/constraint invalid, 429 quota/rate limit, 502 upstream error, 503 fallback/service unavailable.

**Concurrency:** Trip resource includes `version` and `updated_at`; apply-replan checks an `If-Match` version or `expected_trip_version`. Return 409 if another update was applied. Atomic transaction updates one trip version, one revision record, linked stops/legs and outbox events; don't overwrite finished stops or booked transport accidentally.

**Idempotency & jobs:** Planning and replan operations can take seconds. `POST /plan-requests` and `POST /trips/{id}/replans` return `202 Accepted` and `job/request_id`, status, and polling URL; GET routes return `queued|running|completed|failed|expired`, warnings, error codes. Persist job idempotency and dedupe. `POST /trips` returns 201 after atomic confirmation; don't create the same trip twice on retries. Expire unused proposals, e.g. after a configurable interval; revalidate time-sensitive quotes before commitment.

**Caching:** Public cities/categories (long TTL), curated places/stories (versioned), transport departure data (very short TTL/source-dependent), cached route geometry (bounded by origin/destination/mode), never cross-guest response caching for personal itineraries. CDN audio/media with license checks.

**Privacy:** collect the least information necessary. Notification preferences, service permissions, and optional behavioral personalization should have independent choices. Make precise GPS transient by default; support `DELETE /guest-sessions/current`; TTL expired guest sessions and ephemeral AI context. Data retention durations are configuration/legal decisions requiring a documented policy, not assumed to be zero.

## 5. Canonical request/response sketches (Pydantic/OpenAPI starting points)

### 5.1 Onboarding — `PUT /onboarding`

```json
{
  "language": "en",
  "nickname": "Lena",
  "origin_country": "DE",
  "purpose": "tourism",
  "arrival_date": "2026-11-21",
  "departure_date": "2026-11-27",
  "starting_destination_id": "11111111-1111-4111-8111-111111111111",
  "budget": {"amount": "600.00", "currency": "USD"},
  "interests": ["architecture", "local_food"],
  "excluded_place_categories": ["museum"],
  "excluded_transport_modes": ["flight"],
  "dietary_preferences": [],
  "pace": "moderate"
}
```

Minimal required onboarding: language and trip duration/date, starting city, budget plus currency; nickname, origin, purpose and advanced preferences optional if the user skips. Date range and duration must be consistent; lack of fixed dates means transport schedule/price can only be indicative and should be marked as such. **Actual OS permission grants remain on-device.**

### 5.2 Generate plans — `POST /plan-requests` (202)

```json
{
  "start_date": "2026-11-21",
  "end_date": "2026-11-27",
  "start_city_id": "11111111-1111-4111-8111-111111111111",
  "preferred_city_ids": ["22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"],
  "must_visit_place_ids": [],
  "budget": {"amount": "600.00", "currency": "USD"},
  "constraints": {
    "excluded_transport_modes": ["flight"],
    "excluded_place_categories": ["museum"],
    "max_daily_walking_m": 7000,
    "lodging_price_ceiling": {"amount": "40.00", "currency": "USD"},
    "pace": "moderate"
  },
  "option_count": 3
}
```

`202` example: `{"request_id":"44444444-4444-4444-8444-444444444444","status":"queued","poll_after_ms":1000}`. A completed options response includes `option_id`, day plans, overnight `stay_candidate_id`, intra/intercity legs, activity `place_id`s, estimated budget by category, total distance/time, source references, warnings, `feasibility_status` and `generated_at`. An option with an unavailable train must never silently claim confirmed transport.

### 5.3 Commit a plan — `POST /trips`

```json
{
  "plan_request_id": "44444444-4444-4444-8444-444444444444",
  "option_id": "55555555-5555-4555-8555-555555555555",
  "accepted_warnings": ["hotel_availability_not_verified"]
}
```

Return `201` with `trip_id`, immutable revision `version=1`, and normalized itinerary; booking/availability warnings remain visible. Require `Idempotency-Key`.

### 5.4 Replan — `POST /trips/{trip_id}/replans` (202)

```json
{
  "base_trip_version": 3,
  "reason": "late_start",
  "current_time": "2026-11-22T11:20:00+05:00",
  "current_location": {"lat": 41.3111, "lon": 69.2790},
  "instructions": "Keep the train. Skip the museum. Move lunch later.",
  "locked_item_ids": ["booked-train-leg-uuid"]
}
```

Return async job reference. Completed proposal includes `change_set` entries (`keep`, `move`, `replace`, `drop`, `add`), route/cost/time delta, constraints that became impossible, and `new_trip_version_if_applied`. **Nothing is changed until `.../apply`.**

### 5.5 Discover plov — `GET /places?dish=plov&lat=41.31&lon=69.28`

Item should return `place_id`, localized name, coordinates, relevant verified menu items, `opens_at`, hours freshness, cost range with currency and source, walking duration (only if routing checked), `is_partner`, `is_sponsored`, and reason labels. If dish-specific evidence does not exist, say `dish_unverified` instead of certifying it sells plov.

### 5.6 Translation — `POST /translations/turns`

```json
{
  "source_language": "en",
  "target_language": "uz",
  "text": "Does this cost 250000 som for two?",
  "context": "market_purchase",
  "include_audio": false
}
```

Response: original text, translated text, locale/script, uncertainty/clarification flags, numeric spans preserved, optional temporary signed audio asset. Audio uploads require separate content-size/audio-format validation; don't promise full-duplex simultaneous interpretation from a turn-based endpoint.

## 6. Core algorithms and functions — engineering-level specification

These are **private Python use cases/services, NOT extra HTTP routes**. The functions below are proposed responsibilities and executable pseudocode targets; they are not claims that production-grade datasets or algorithms already exist.

### 6.1 Understand user requests without inventing data

```python
async def parse_travel_intent(text: str, language: str, context: TripContext) -> TravelIntent:
    """LLM -> typed intent JSON; validate entity names, money and explicit exclusions."""

async def dispatch_assistant_tool(intent: TravelIntent, principal: GuestPrincipal) -> ToolResult:
    """Allowlisted tools only, authorization + parameter validation + timeouts."""
```

Input examples: "I hate museums", "add plov", "no plane", "I'm two hours late", "where can I stay?", "translate this". Extract structured intent and confidence; prompt for the missing essential information rather than pretending it's known. The assistant cannot call arbitrary URLs, SQL or raw shell commands. The back end maps intents to typed service functions such as `get_place_candidates`, `request_plan_generation`, `build_replan_proposal`, `log_expense`, and `translate_turn`.

### 6.2 Data normalization and source resolution

```python
async def load_verified_places(city_ids: list[UUID], filters: PlaceFilters) -> list[Place]: ...
async def get_transport_options(origin: GeoPoint, destination: GeoPoint, when: datetime, modes: set[str]) -> list[TransportOption]: ...
async def get_stay_candidates(city_id: UUID, check_in: date, check_out: date, budget: Money) -> list[StayOption]: ...
async def get_travel_time_matrix(points: list[GeoPoint], mode: Mode) -> DurationMatrix: ...
def normalize_provider_fact(raw: Mapping, provider: str) -> SourcedFact: ...
def deduplicate_places(records: list[ProviderPlace]) -> list[PlaceCandidate]: ...
```

Normalize currencies, units, schedule time zones, stop IDs, provider identifiers, location geometry, menu dish vocabulary (`plov`, `osh`, variants), and duplicates. Source allowlisting/licensing must be enforced. Unknown price/availability remains unknown, never becomes zero or `available=true`.

### 6.3 Generate **three materially different but feasible travel plans**

```python
async def generate_plan_options(request: PlanRequest) -> list[PlanOption]:
    constraints = validate_and_normalize_constraints(request)
    cities = await select_city_sequence_candidates(constraints)
    transport = await collect_intercity_and_local_transport(cities, constraints)
    stays = await collect_overnight_stay_candidates(cities, constraints)
    activities = await collect_places_with_hours_and_visit_times(cities, constraints)
    options = solve_joint_trip_candidates(cities, transport, stays, activities, constraints)
    feasible = [x for x in options if validate_itinerary(x, constraints).is_feasible]
    diverse = select_diverse_top_k(feasible, k=3)
    return [attach_costs_sources_and_warnings(x) for x in diverse]
```

**Planning layers:**

1. **Hard constraints:** fixed travel dates, booked/must-keep legs, excluded transport/place types, accessibility/dietary hard requirements, confirmed closures, minimum transfer buffer, check-in/check-out windows, budget ceiling if designated hard, no time overlap. Enforce in code before ranking.
2. **Intercity routing:** choose feasible city order(s), place train/bus/car/air legs in day schedules; distinguish fixed scheduled service from flexible driving. For scheduled public transport, enforce local departure `>= ready_time + transfer_buffer` and station access time. Never assume booking availability from timetable alone.
3. **Overnight stay allocation:** choose accommodation per city/night; include check-in logistics and luggage/transfer time. Availability and rate are tentative unless provider confirms them.
4. **Within-city day planning:** cluster nearby places, use opening-hour windows, meal/rest stops, walking limits and actual routing travel matrix. Build time-feasible intervals; schedule breaks.
5. **Optimization:** start with a constrained greedy/beam-search heuristic for a small number of cities/stops. If solution quality demands it, use OR-Tools CP-SAT or routing solver for time windows; avoid introducing a complicated optimizer until test cases prove need. Define a weighted objective combining preference fit, cost, fatigue, variety and transit duration. Reject hard-constraint violations regardless of score.
6. **Three alternatives:** diversify by budget, comfort, activity theme and city sequence (where feasible); don't return cosmetic rewordings. If only one or two feasible plans exist, return fewer with an explicit explanation instead of fabricating three.
7. **Provenance and QA:** validate each departure, place, stay and estimated cost; attach `source`, `checked_at`, `estimate_status`, warnings, and overall feasibility grade. No claim of a booked room or ticket without confirmation.

**Cost model:** `total = intercity_transport + local_transport + accommodation_nights + meals + tickets + optional_reserve`, with separate `known_cost`, `estimated_cost` and `unknown_cost_count`. Currency conversions use a timestamped exchange rate. **Unknown != free.**

**Non-functional algorithm targets:** bounded candidates (cities, POIs, stays per destination), cancellation, provider timeouts, partial-result warnings, per-request AI/token cost cap, cache shared public routing primitives, async worker queue. Record how many candidates/constraints were considered for diagnostics without keeping unnecessary personal data.

### 6.4 Replanning and delay detection

```python
def calculate_schedule_drift(now: datetime, progress: TripProgress, location: GeoPoint | None) -> DriftAssessment: ...
async def propose_replan(trip: Trip, reason: ReplanReason, constraints: NewConstraints) -> ReplanProposal: ...
async def apply_replan_atomically(trip_id: UUID, revision: UUID, expected_version: int) -> Trip: ...
```

- Trigger manually from text/UI first; optional location-based late warnings only during an active tour, with consent and platform capabilities.
- **Freeze:** already completed stops, paid/booked transport, confirmed reservations, and user-locked commitments. If impossibility occurs, surface a conflict with alternatives; never silently cancel a booking.
- Re-estimate ETA and opening windows; reschedule remaining unbooked stops and meals; recompute lodging impacts when city order changes; compute route/time/budget deltas.
- Emit **immutable proposal** with diff, warnings, TTL. On confirmation, run an optimistic-version check and commit a new trip version in one transaction; retain audit/revision history for undo where safe.
- Handle stale map provider data, phone offline, time-zone changes and no-location cases with "manual current location/time" fallback.

### 6.5 Personalized recommendations and advertising

```python
def derive_preference_weights(explicit: dict, consented_events: list[Event]) -> PreferenceVector: ...
async def retrieve_candidates(query: DiscoveryQuery, context: TravelContext) -> list[PlaceCandidate]: ...
def filter_hard_constraints(candidates, context) -> list[PlaceCandidate]: ...
def rank_organic(candidates, context) -> list[RankedPlace]: ...
def select_disclosed_partner_slots(organic, eligible_partners, context) -> list[RankedPlace]: ...
```

1. Start with **explicit preferences** and current ask; never override strong exclusions with clicks or ads.
2. Use a small set of consented behavior signals (save/add to trip > click > view; dismiss is weak and time-dependent). Apply recency decay, minimum evidence and a visible reset mechanism; keep a local-only variant if tracking is declined.
3. Candidate retrieval: curated POI + verified menu/dish tags + optionally licensed third-party place search; PostGIS radius for location, then route duration for shortlist. Filter open hours, travel times, dietary constraints, price fit, stale claims.
4. Organic ranking factors: relevance, verified quality, hours freshness, distance/travel time, price fit, novelty and accessibility. Use explanation tags like `matches_food_interest` or `within_10_min_walk` only when supported.
5. Sponsored candidates are separately evaluated for relevance and quality, capped in placement and **always labeled sponsored/partner**. Never let sponsorship generate false discounts, reviews or safety claims. Log explainable impressions/clicks only where consented.
6. Cold start: use explicit trip context + time/city/category; no need to train embeddings or ML ranking models initially. Measure and tune weights when sufficiently reliable data exists.

### 6.6 Place, restaurant and menu ingestion

```python
async def import_places(source: ExternalPlaceProvider) -> ImportReport: ...
async def match_place_duplicates(candidate: PlaceCandidate) -> MatchDecision: ...
async def validate_partner_claims(submission: PartnerSubmission) -> ReviewResult: ...
async def refresh_source_facts(place_ids: list[UUID]) -> None: ...
```

Use source-specific adapters with licensed fields, identifiers, attribution and update rules. Store one canonical `places` row and a `place_source_refs` mapping. Deduplicate via coordinates + normalized names + phone/external identifiers with manual moderation for ambiguous matches. Restaurants must have structured `dishes`/`menu_items` for truthful "where can I eat plov?" recommendations; free-form LLM knowledge is insufficient. Mark merchant-submitted rates and dishes with verification state and last-updated timestamp.

### 6.7 Virtual walking guide, proximity and direction

```python
def select_nearby_story_triggers(location: GeoPoint, guide_index: list[GuideTrigger]) -> list[GuideTrigger]: ...
def bearing_between(a: GeoPoint, b: GeoPoint) -> float: ...
def relative_bearing(user_heading_deg: float, target_bearing_deg: float) -> float: ...
def should_play_story(trigger: GuideTrigger, gps_accuracy_m: float, last_played_at: datetime | None) -> bool: ...
```

On device: download nearby story trigger metadata (geofence radius, point, content version); apply GPS accuracy threshold, enter/exit hysteresis and cooldown. Do not trigger one story repeatedly as GPS jumps. Compass-dependent "look left" should be shown only when heading quality is sufficient, otherwise say "nearby". Start with text guide; later add narrated audio via signed CDN assets and OS-compatible audio/background behavior. Do not assume iOS/Android wake-word/background geofences operate identically in terminated apps.

### 6.8 Translator and voice pipeline

```python
async def translate_turn(source_text: str, source_lang: str, target_lang: str, context: str) -> TranslationTurn: ...
async def process_text_assistant_turn(guest: GuestPrincipal, text: str, context: AssistantContext) -> AssistantResult: ...
async def stream_voice_turn(session: VoiceSession, audio_frames: AsyncIterator[bytes]) -> AsyncIterator[VoiceEvent]: ...
```

**MVP:** EN/RU/UZ text translation (both directions), text chat. Add mobile push-to-talk audio in P1: audio -> STT -> text verification -> translation/assistant -> optional TTS -> local Rive mouth signal. Echo source and translated text, flag uncertain personal names, numbers, currencies and prices. Never say a seller definitely offered a particular price if recognition confidence is low. Protect against prompt injection in merchant menu content and upstream web results. Set maximum session/audio length, concurrency and API budget quotas.

**WebSocket wire protocol (`/ws/v1/assistant`):** auth via a short-lived scoped handshake or platform-supported secure headers, then JSON control envelopes (`protocol_version`, `session_id`, `turn_id`, `event_id`, `type`) and binary audio packets with sequence numbers/codec metadata negotiated during `session.start`. Client events: `session.start`, `audio.start`, `audio.chunk` (binary), `audio.end`, `context.update`, `turn.cancel`, `session.end`. Server: `session.ready`, `transcript.partial`, `transcript.final`, `assistant.status`, `assistant.text.delta`, `assistant.audio.chunk`, `assistant.ui_action`, `assistant.turn.complete`, `assistant.error`. Handle cancellation/backpressure, reconnect with fresh session, bounded parallel turns, audio provider outage and transport interruption. Server-issued UI action types must be validated against a strict allowlist; client never executes arbitrary LLM-generated code.

### 6.9 Expenses, budget and reminders

```python
def evaluate_trip_budget(trip: Trip, expenses: list[Expense]) -> BudgetSummary: ...
def recalculate_budget_forecast(trip: Trip, current_expenses: list[Expense], rates: RateSnapshot) -> Forecast: ...
async def schedule_daily_briefing(trip_id: UUID, local_date: date) -> None: ...
```

Budget rows must distinguish projected vs recorded spending and deduplicate expense retries. If an expense is extracted from speech, confirm ambiguous amount/currency/merchant before saving. Reminders are worker-produced events dispatched through the mobile push provider only after permission and token registration. Respect user quiet hours and time zone; no guarantee of lock-screen background narration.

## 7. PostgreSQL / PostGIS — logical ERD and schema ownership

```mermaid
 erDiagram
    guest_sessions ||--o{ trips : owns
    guest_sessions ||--o{ plan_requests : creates
    trips ||--o{ trip_revisions : versions
    trips ||--o{ trip_days : includes
    trip_days ||--o{ trip_stops : schedules
    trips ||--o{ transport_legs : travels
    trips ||--o{ trip_stays : sleeps
    trips ||--o{ expenses : records
    places ||--o{ trip_stops : referenced_by
    places ||--o{ guide_stories : describes
    places ||--o{ menu_items : offers
    places ||--o{ place_source_refs : mapped_to
    places ||--o{ partner_venues : may_be_partner
    partner_venues ||--o{ partner_offers : publishes
    partner_venues ||--o{ partner_staff : authorized_staff
    partner_venues ||--o{ subscriptions : billed
```

### Proposed tables (implement incrementally)

| Domain | Tables / key notes |
|---|---|
| Identity | `guest_sessions` (random ID, hashed rotating refresh credential, expiry/revocation); `guest_consents`, optionally encrypted short `trip_contexts`; `staff_users`, `partner_staff` with role/membership |
| Destination/POI | `destinations`, `places` (PostGIS `geography(Point,4326)`), `place_categories`, `place_source_refs`, `opening_hour_rules`, `menus`, `menu_items`, `place_media` |
| Data sources | `source_snapshots`, `provider_sync_jobs`, `data_quality_flags` (provenance, fetched time, terms, review status) |
| Transport | `transport_operators`, `transport_stations`, `transport_services`, `scheduled_departures` **only if licensed data source exists**, `transport_quotes` (short TTL), `transport_legs` |
| Accommodation | `stay_listings` (or places with stay sub-type), `stay_quotes` (short TTL), `trip_stays` (one overnight assignment per date; no booking claim), `experiences`, `experience_providers` for verified day trips |
| Trip planner | `plan_requests` (queued/running/completed), `plan_options` (JSONB snapshot if temporary), `trips` (`version`, `status`), `trip_days`, `trip_stops`, `trip_revisions` (immutable diffs), `replan_requests`, `trip_locks` |
| Finance | `trip_budgets`, `expenses`, `exchange_rate_snapshots` (never silently rewrite historical original amount) |
| AI/personalization | `assistant_sessions` ephemeral, `conversation_summaries` optional consent/TTL, `recommendation_events` opt-in, `preference_weights` privacy bounded, `provider_usage` aggregate |
| Guides | `guide_stories` with factual references + moderation, `guide_translations`, `guide_assets`, `guide_geofences`, `offline_pack_manifests` |
| Partner | `partner_venues`, `partner_offers`, `campaigns`, `subscription_accounts`, `payment_webhook_deliveries`, `partner_referral_events`, `audit_log` |
| Ops | `jobs`, `idempotency_records`, `outbox_events`, `notifications`, `device_push_tokens` |

**Geographic index:** `CREATE INDEX ix_places_geog ON places USING GIST (location);` and use `ST_DWithin(places.location, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :radius_m)` in meter-based proximity queries. Store and compare geometry carefully: longitude is first in `ST_MakePoint`, while the public API uses named `lat` and `lon`. See PostGIS docs linked below.

**Other important indexes/constraints:** unique `(guest_id, idempotency_key)` on mutation records; unique `(trip_id, version)`; `trip_stops(trip_day_id, sort_order)`; `transport_legs(trip_id, depart_at)`; `source_refs(provider, external_id)` unique; GIN on small structured menu/tag arrays when query patterns justify it; membership indexes on `partner_staff`. Foreign keys and `CHECK` constraints for nonnegative costs, valid schedule ordering and enumerated states. Use partial indexes on approved active partners and active trips where measured queries require them.

**Separate tables vs JSONB:** SQL rows for relationships, time-series event facts and constrained trip stops/legs; JSONB for provider-specific metadata, temporary generated plan snapshots and flexible feature flags. Do not put the entire evolving canonical itinerary only in one unvalidated JSON cell.

## 8. How modules communicate: a professional code layout

```text
samo-platform/
├── apps/
│   ├── mobile/                        # React Native + Expo (out of backend scope)
│   ├── web/                           # Next.js for partner/admin (later)
│   └── backend/
│       ├── pyproject.toml
│       ├── alembic.ini
│       ├── migrations/                # Alembic revision files
│       ├── src/samo/
│       │   ├── main.py
│       │   ├── bootstrap.py           # DI/composition root
│       │   ├── core/
│       │   │   ├── config.py
│       │   │   ├── db.py
│       │   │   ├── auth.py
│       │   │   ├── errors.py
│       │   │   └── observability.py
│       │   ├── api/
│       │   │   ├── router.py          # Mount versioned routers
│       │   │   └── websocket.py
│       │   ├── modules/
│       │   │   ├── guests/
│       │   │   ├── places/
│       │   │   ├── transport/
│       │   │   ├── stays/
│       │   │   ├── planning/
│       │   │   ├── trips/
│       │   │   ├── budgets/
│       │   │   ├── recommendations/
│       │   │   ├── assistant/
│       │   │   ├── translation/
│       │   │   ├── guides/
│       │   │   ├── notifications/
│       │   │   ├── partners/
│       │   │   └── admin/
│       │   ├── integrations/
│       │   │   ├── llm/
│       │   │   ├── stt_tts/
│       │   │   ├── maps/
│       │   │   ├── transport/
│       │   │   ├── places/
│       │   │   ├── stays/
│       │   │   └── payments/
│       │   └── workers/
│       │       ├── tasks.py
│       │       └── scheduler.py
│       └── tests/
│           ├── unit/
│           ├── integration/
│           ├── contract/
│           └── e2e/
├── packages/api-client/             # Generated TypeScript from OpenAPI
├── infrastructure/                  # Docker, reverse proxy, migrations
├── docs/
│   ├── adr/                         # Architecture Decision Records
│   ├── api/                         # Contract examples and changelog
│   └── runbooks/                    # Operations/failure handling
└── .github/workflows/
```

### Inside a representative module

```text
modules/trips/
├── router.py          # FastAPI declarations only
├── schemas.py         # Request/response DTOs (Pydantic)
├── models.py          # ORM mappings
├── service.py         # Use-case orchestration
├── domain.py          # Invariants, value objects, pure rule functions
├── repository.py      # Narrow SQL queries for aggregate
└── errors.py          # Explicit domain error types
```

Don't automatically create six files for trivial modules; the template shows separation of concerns as modules grow. Use application services with constructor-injected repositories/ports. Keep database transactions scoped to a single request/job command (not across external HTTP calls). For changes requiring outgoing events, write an **outbox row in the same transaction**, and let a worker deliver it. Avoid distributed transactions with map/AI providers.

**Important dependency rule:** `assistant` imports public *service interfaces*, not SQL tables from other modules. `planning` consumes `TransportSearch`, `StaySearch`, `PlaceCatalog`, `Directions` protocols; `trips` saves validated plan snapshots. `partners` owns paid-campaign rules; `recommendations` decides whether/where a partner is eligible. `admin` calls the same domain mutation use cases under stronger permissions, rather than maintaining a parallel business implementation.

### Example use case / controller flow

```python
# module: planning/router.py (illustrative, not copy-paste complete)
@router.post("/plan-requests", status_code=202, response_model=PlanRequestAccepted)
async def create_plan_request(
    payload: PlanRequestCreate,
    guest: GuestPrincipal = Depends(require_guest),
    service: PlanRequestService = Depends(get_plan_request_service),
):
    return await service.enqueue(guest_id=guest.id, payload=payload)

# Planning worker: fetch provider snapshots, solve/validate, persist plan options,
# mark completed; reject or return warnings for missing authoritative data.
```

## 9. Priority plan with acceptance criteria

### Phase 0 — Scope a credible first end-to-end product (P0 routes)

- [ ] Define Pydantic types and schema contract, generate TS client, create database migration/seed infrastructure.
- [ ] Guest creation/refresh/deletion policy; 3 locales and context onboarding without mandatory sign-up.
- [ ] Curated POIs, opening hours, dish/menu tags where available, map geometry, city coverage (start one corridor/city).
- [ ] Transport/stays provider adapters with **mock and real modes**, accurately label unverified timetable/quote data. Validate integration rights.
- [ ] Plan job -> 1–3 feasible variants -> confirm trip -> day timeline -> progress stop -> replan proposal/apply.
- [ ] Budget estimate (separate unknown costs) and simple personalized search using explicit preferences.
- [ ] Text assistant using only approved tools; text translation EN/RU/UZ; location-triggered **text** guide; basic admin seeded POIs/stories.
- [ ] Contract tests, guest ownership/security tests, itinerary feasibility fixtures, offline/unavailable provider fallback.

**P0 definition of done:** a first-time guest chooses a language, enters the minimum information, gets a feasible multi-day trip (including labeled transport/stay candidates), accepts it, sees the timeline and nearby plov options, skips a stop, receives a safe proposed replan, and translates a text phrase. No claim of actually booking transportation or hotels. P0 isn't necessarily a 48-hour hackathon scope—use an even narrower demo slice if time demands.

### Phase 1 — Reliability and voice/guide experience (P1 routes)

- [ ] Add push-to-talk voice WS + STT/TTS with interruption, transcripts and local lip-sync; preserve text fallback.
- [ ] Expense tracking and forecast, offline pack manifests, saved place *local-only* cache, phrasebook and guide-audio assets.
- [ ] Notification delivery worker with user-controlled consent and time zone; delay-report-assisted replanning.
- [ ] Monitoring, source ingestion/refresh, SLOs, cost quotas and QA pipeline; limited consented interaction events.

### Phase 2 — Partner SaaS and broader content (P2 routes)

- [ ] Staff authentication/authorization, partner venue ownership, editing workflows and content moderation.
- [ ] Verified menu/offer management, sponsored placement controls, referral attribution and aggregated dashboards.
- [ ] Subscription checkout hosted by payment processor + secure webhook processing; billing operations and audit logs.
- [ ] Expand provider/city coverage only after measured transport/hotel data reliability; optional cloud bookmark sync and advanced wake word.

### Release / quality gates a team lead should enforce

| Gate | Acceptance check |
|---|---|
| API contract | OpenAPI schema checked into CI; generated client matches; no duplicate path/method; breaking changes reviewed |
| Authentication | Guest token expiration/rotation; B2B role and venue ownership enforced; no IDOR (cross-guest trip access) |
| Planning | No time overlap, impossible transfers, excluded transport, closed visits; every estimate labeled; 3 alternatives if 3 truly feasible |
| Replan | Booked/finished stops preserved; stale version returns 409; apply atomic/idempotent; manual fallback |
| Data provenance | Missing provider -> warning, never invented data; source freshness visible; external licensing verified |
| Translation | Numeric amounts/currencies preserved in test set; low-confidence text flagged; no silent harmful mistranslations |
| Recommendation | Hard exclusions honored; sponsored flagged; sensitive inference not used for ad targeting |
| Observability | Structured redacted logs, trace ID, provider latency/usage, retry counts, queue backlog dashboards |
| Testing | Unit domain rules + test-DB integration + contract + provider stub + device E2E smoke tests |
| Recovery | Migration rollback plan, periodic backups/restore drill, worker dead-letter handling, circuit breaker/timeouts |

### Recommended tests (example fixture list)

1. Trip with no allowed transport mode -> `unfeasible` response, not fictional route.
2. Last train departs before arrival at station -> do not schedule it.
3. Crosses midnight / different local calendar date -> correct overnight accommodation assignment.
4. Museum explicitly excluded but otherwise high ranking -> excluded from plan and recommendations.
5. Place open only in morning -> afternoon schedule rejected or rearranged.
6. Hotel has only estimated price, no booking API -> price marked estimated and availability unknown.
7. Late tourist after paid train booked -> preserve locked train, offer alternatives or warn of impossibility.
8. Concurrent apply-replan requests -> only correct expected version committed.
9. Taxi expense request retries -> one expense.
10. Plov query with no verified menu -> candidate marked uncertain, not a guaranteed plov restaurant.
11. Partner attempts edit another partner's venue -> 403/404.
12. Provider outage or slow LLM -> bounded timeout and user-facing actionable fallback.
13. Uzbek/Russian/English translation tests with numbers: `250,000 UZS` and quantity `2` preserved.
14. Geofence trigger near threshold with GPS noise -> hysteresis/cooldown prevents repeated narration.
15. Guest deletion -> token revoked and retained guest data deletion workflow; aggregate partner analytics unaffected only if appropriately anonymized.

## 10. Operations, security, privacy and cost controls

**Security checklist**

- HTTPS everywhere; short access-token TTL; rotate guest refresh credentials, hash refresh secrets at rest; revoke on deletion. Staff access through an established OIDC/OAuth provider with MFA; route authorization checks role **and** venue ownership.
- Schema-validate all API/LLM tool input; explicit outbound provider host allowlist; defend against prompt injection in POI descriptions and partner messages; sanitize HTML; signed object URLs for protected assets.
- Rate-limit per guest, IP and payment/admin principal; per-day speech/minutes/token caps and provider cost circuit breakers. Limit content length, request body size, upload formats and audio frame bandwidth.
- Partner monetization: validate webhook signature with raw body, replay window and unique delivery ID; process idempotently; never grant subscription status based solely on a browser return URL.
- Store no raw microphone recordings by default; do not store continuous GPS history. If optional telemetry is introduced, state purpose, consent, retention and access restrictions clearly; allow opt-out and guest-data deletion.
- Admin & partner operations are audited; backups encrypted; database roles least privilege; no API secrets in mobile bundle; map keys that must be public are domain/app restricted where provider supports it.

**Reliability and deployment**

- Environments: `local`, `staging`, `production`, each with own DB/provider credentials. Docker + CI/CD; controlled Alembic migrations on deploy; liveness/readiness checks; backup/restore tests; no Kubernetes at initial scale.
- Retries only for explicitly safe/idempotent operations; exponential backoff and jitter, circuit-breakers for provider faults. External provider calls outside DB transactions. Queue TTL/retry/dead-letter for plan generation and imports.
- Measure API p50/p95/p99 latency, planning task duration/timeout rate, routing data freshness, cache hit ratio, WS connection stability, speech time-to-first-transcript/audio, cost per plan and per guest day, successful trip plan vs unfeasible rate, translation feedback and organic vs sponsored distribution.
- Product-level SLOs should be established **after actual baselines**, not imported from old blueprint's optimistic "800ms voice" or per-tourist cost claims.

**Fallback policy**

- Route provider down: show existing cached geometry marked stale; allow basic destination browsing; do not pretend you recalculated a route.
- Train/flight availability unknown: show published timetable only with a provider link and clear unverified availability; no fake booking button.
- STT/TTS down: text chat and typed translator still usable.
- GPS denied: manual choose city/place; no guide trigger or inferred movement.
- Offline: cached itinerary, saved phrasebook and downloaded stories; no new real-time schedules/AI claims.

## 11. External providers: research/contract validation before implementation

| Needed data/capability | Recommended adapter interface | Actual launch gating question |
|---|---|---|
| Places, hours, menu, restaurant search | `PlacesProvider.search/get/details` + curated PostGIS catalog | Can we legally fetch/cache/show place and review data under chosen provider's terms? Are dish/price fields actually supplied? |
| Walking/driving duration and route geometry | `DirectionsProvider.route/matrix` | Is mode-specific pedestrian/public transit routing supported in target areas? Do not assume OSRM demo server is a commercial SLA. |
| Trains/intercity buses/air | `TransportProvider.search/get_departures` | Is there an official API or licensed dataset with service dates, fares, seat availability and live updates? If not use curated schedule snapshots with disclosure. |
| Accommodations | `StayProvider.search/get_offers` | Can a contracted provider verify dates, prices, inventory, referral URLs? Without it, show directory/indicative pricing only. |
| Translation/AI | `LLMProvider`, `STTProvider`, `TranslationProvider`, `TTSProvider` | Test EN/RU/UZ in actual noisy bazaar conditions; measure cost, numeric fidelity, latency and data handling. |
| Weather/context | `WeatherProvider.forecast` | Forecast coverage, rate limits, location consent, cache freshness. Weather is contextual, not a hard dependency for core trip retrieval. |
| Payments/partner subscriptions | `BillingProvider` | Local legal entity, payment availability, invoices/tax handling, verified webhook and SaaS subscription support. |
| Push notifications | `PushProvider.send` | Permission model, token invalidation, schedule/quiet-hour behavior, delivery limitations. |

**References consulted** (official documentation as of blueprint date):

- [FastAPI — dependencies/security](https://fastapi.tiangolo.com/tutorial/dependencies/)
- [FastAPI — WebSockets](https://fastapi.tiangolo.com/advanced/websockets/)
- [PostGIS — `ST_DWithin`](https://postgis.net/docs/ST_DWithin.html)
- [GTFS — Schedule and Realtime overview](https://gtfs.org/documentation/overview/)
- [Expo — location and background constraints](https://docs.expo.dev/versions/latest/sdk/location/)

**Important:** The user-supplied older Safar specs contained suggested specific provider names, optimistic prices/latencies and assumptions about 3D maps/background wake-word. Those are *unverified design ideas*, not signed provider agreements. Treat the current Samo/owl, EN/RU/UZ, guest-first and text-guide-first requirements as authoritative over those older suggestions.

## 12. Architectural decision records (ADRs) to keep

| ID | Decision | Rationale / change trigger |
|---|---|---|
| ADR-001 | Modular monolith over microservices | Minimize operational complexity; extract voice/data ingestion later only with evidence of independent scale/ownership |
| ADR-002 | Guest identity without tourist passwords | No onboarding friction; tradeoff: no guaranteed recovery without optional sign-in |
| ADR-003 | Local-first + minimal server copy | Offline usability + consistent dynamic planning; consent, TTL and deletion required |
| ADR-004 | Postgres/PostGIS as system of record | Relational itinerary consistency and indexed spatial search; add pgvector only for demonstrated semantic-search need |
| ADR-005 | Async planning jobs with immutable proposals | Slow providers and replan approval; avoid request timeout and silent overwrites |
| ADR-006 | Provider-agnostic integration ports | Avoid vendor lock-in; many Uzbekistan data providers may lack dependable APIs |
| ADR-007 | Hybrid deterministic + LLM planner | LLM for intent/communication, algorithms for hard constraints and evidence |
| ADR-008 | Organic ranking + clearly labeled sponsorship | Trust, compliance and defensible partner reporting |
| ADR-009 | Client geofence + text-first guide | Battery/privacy and OS platform limitations; audio later |
| ADR-010 | OpenAPI-first and generated TS clients | Mobile, web and backend contracts remain in sync |

## 13. Outstanding product decisions (blocker/risk register)

These are deliberate open points, not reasons to stop designing the backend. Defaults below make the architecture implementable until the team decides otherwise.

| Decision | Default for MVP | Owner / test |
|---|---|---|
| Is a tourist trip fully local or minimally server-persisted? | Minimal anonymous backend copy + local cache | Product/security; delete/uninstall UX |
| Is Samo actually booking hotel/train/tour? | **No**; external booking/referral links, truthful provider status | Business/product contracts |
| Which corridor/city first? | Curated Tashkent + Samarkand with real or visibly illustrative service data | Product/data engineering |
| Need exact travel dates? | Ask arrival/departure date; only duration yields illustrative plans, not confirmed departures | UX/product |
| How many variants? | Request up to 3 feasible ones, fewer if supply constrained | Planning QA |
| App languages? | Uzbek, Russian, English first | Translation QA |
| Voice priorities? | Text assistant + text translation P0; turn-based voice P1 | Mobile/AI |
| How personal are recommendations? | Explicit context default; behavioral learning consented and resettable | Privacy/product |
| Are partner visits counted from GPS? | **No**; only defensible attributed click/lead/redemption events | Business analytics/legal |
| What is "real time" transport? | Published schedule unless operator supplies licensed live status | Data engineering |
| Data ownership and partner claims? | Curated catalog, sources/licensing, manual moderation for edits | Admin/content |

---

## Professional backend lead's immediate action checklist

1. **Write ADR-001…ADR-010 and confirm the small set of open business decisions.** Keep routing and pricing provider availability at the top of the risk register.
2. **Create an OpenAPI-first P0 contract** (starting with `POST /guest-sessions`, `PUT /onboarding`, `GET /places`, `GET /transport/search`, `POST /plan-requests`, `POST /trips`, `POST /trips/{id}/replans`, `POST /trips/{id}/replans/{id}/apply`, `POST /assistant/messages`), with realistic examples, errors, auth and idempotency.
3. **Build an ERD and first Alembic migrations**, then implement one vertical slice from onboarding through a verified two-city plan and replan. Use provider mocks until licensed real transport/stays data is confirmed.
4. **Enforce architecture with CI:** lint/types/tests, OpenAPI schema diff, provider contract tests and migration tests. Assign clear module ownership and review every crossing of domain boundaries.
5. **Add voice, offline narration, businesses and billing in later increments** without changing the trip aggregate's fundamental identity/versioning model.

**Final recommendation:** The **116 business REST routes** are a complete *planning inventory*, **not** the sprint backlog. Implement the **P0 subset** in sensible vertical slices; several P0 admin creation routes can initially be satisfied with protected import scripts rather than dedicated UI. A senior team lead would validate data-provider contracts and hard itinerary constraints before optimizing or polishing the AI voice experience.
