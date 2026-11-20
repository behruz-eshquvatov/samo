# Samo backend

The FastAPI backend provides anonymous guest onboarding, place discovery, transport search, accommodation listings, and draft itineraries for Tashkent and Samarkand. Swagger UI shows the current API at `/docs`.

See [External data to revisit](EXTERNAL_DATA.md) for postponed integrations and potential data partners.
See the [Russian API guide](API_GUIDE_RU.md) for business endpoints,
the [P0 audit](P0_AUDIT.md) for MVP design decisions, and the [P2 audit](P2_AUDIT.md) for partner SaaS and operations.

## Run locally

Use Python 3.11 or later and a PostgreSQL database with PostGIS available. This command starts PostgreSQL with PostGIS in Docker using local development credentials. [PostGIS Docker images](https://github.com/postgis/docker-postgis)

```sh
docker run --rm --name samo-db -e POSTGRES_USER=samo -e POSTGRES_PASSWORD=samo -e POSTGRES_DB=samo -p 127.0.0.1:5432:5432 -d postgis/postgis:16-3.7
```

From the repository root, set up the application.

```powershell
cd backend
python -m venv .venv
Copy-Item .env.example .env
.venv/Scripts/python.exe -m pip install -e ".[dev]"
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m uvicorn samo.main:app --loop asyncio:SelectorEventLoop --no-access-log --reload
```

On macOS or Linux, use `cp` and `.venv/bin/python`. Set `SAMO_DATABASE_URL` in `.env` if your database connection differs from the example. If the migration role lacks permission to enable PostGIS, have a database administrator run `CREATE EXTENSION IF NOT EXISTS postgis` in the Samo database before migrating. `GET /health/live` checks the API process, and `GET /health/ready` checks access to the migrated application tables. The explicit event loop supports Psycopg on Windows. [Psycopg async documentation](https://www.psycopg.org/psycopg3/docs/advanced/async.html)

## Guest flow

1. Call `POST /api/v1/guest-sessions` and save both returned credentials in device secure storage.
2. Call `GET /api/v1/destinations` to pick a starting city. Send `PUT /api/v1/onboarding` with the city ID, language, budget, and either both travel dates or a duration. A supplied date range counts both arrival and departure days. Keep the nickname on the device.
3. Send `Authorization: Bearer <access_token>` on guest routes. When access expires, send `{"refresh_token":"..."}` to `POST /api/v1/guest-sessions/refresh` and replace both credentials. Serialize refreshes on the client because each refresh credential can be used once.
4. Call `DELETE /api/v1/guest-sessions/current` to delete the session and its onboarding data.

The local defaults are a 15-minute access credential and a fixed 30-day session. Expired sessions stop authenticating. For a hosted environment, schedule `DELETE FROM guest_sessions WHERE expires_at <= now()` in PostgreSQL to remove expired rows, set `SAMO_DOCS_ENABLED=false` to disable public API documentation, and configure HTTPS and request limits at ingress.

## Place discovery

- `GET /api/v1/place-categories` lists the localized category taxonomy.
- `GET /api/v1/places` browses the seeded catalog. Optional filters are `destination_id`, `category`, `dish` (for example, `plov`), `wheelchair_accessible`, and `max_price` with `currency`. The price filter matches recorded price ranges whose upper bound fits the budget. Accessibility refers to the reported entrance.
- `GET /api/v1/places/{place_id}?language=uz` returns a localized description and published hours where available. Source records carry a review date. Published hours and dish listings can change. Seed prices are unknown.
- `GET /api/v1/places/{place_id}/hours?date=2026-12-01` reports published open or closed hours for a date, or `unknown` if reviewed data does not cover it. A venue-hours snapshot can include weekdays, closure dates, extended hours and entry requirements.
- `GET /api/v1/places/nearby?lat=41.32677&lon=69.23506&radius_m=2000&consent_location=true` requires a guest access token. It applies the same browse filters and ranks matches by straight-line distance, with a maximum radius of 20 km.

For list endpoints, pass `limit` and use the returned `next_cursor` unchanged with the same filters and search position. For nearby requests, the backend uses coordinates only to run the search and marks responses `no-store`. Keep query strings out of ingress access logs and tracing, and use Uvicorn’s `--no-access-log` as shown above.

### Saved places

- `POST /api/v1/saved-places` accepts `{"place_id":"<catalog-place-uuid>"}` and returns the saved place and its timestamp. Saving an existing place again returns the same timestamp.
- `GET /api/v1/saved-places?language=uz` lists the guest's saved places, newest first, with names from the current catalog. Use `limit` and `next_cursor` to paginate.
- `DELETE /api/v1/saved-places/{place_id}` removes the place from the guest's list. Repeating the request returns 204.

These endpoints require a guest token. Deleting the guest session also deletes its saved places.

## Transport and directions

- `GET /api/v1/transport/modes` is public and reports configured intercity transport and routing modes.
- `GET /api/v1/transport/search` requires a guest token plus `origin_id`, `destination_id` and an ISO `date`. Use `mode=train`, `mode=bus`, or `mode=flight` to filter. Without a filter, results combine the configured schedules by departure time. Results include links to the source or operator for a final check.
- `GET /api/v1/transport/options/{option_id}` returns a previously listed option for an authenticated guest. Unset both rail timetable paths and set `SAMO_TRANSPORT_DEMO_ENABLED=true` for local development to enable illustrative rail options in either direction for the current day and the next 29 days in Uzbekistan.
- `GET /api/v1/routes/directions` requires a guest token and `origin_lat`, `origin_lon`, `destination_lat`, `destination_lon` and optional `mode=walking` or `mode=driving`. It returns GeoJSON geometry, meters and seconds from OSRM. Configure `SAMO_OSRM_WALKING_URL` and/or `SAMO_OSRM_DRIVING_URL` with trusted base URLs for services built with the corresponding profiles. Unconfigured modes return 503. [OSRM route API](https://project-osrm.org/docs/v5.24.0/api/#route-service)

Only send a guest's current location after they agree to share it. Route coordinates are sent to the configured OSRM service and are not stored by Samo. Keep coordinate-bearing URLs out of proxy, HTTP client and routing-provider logs.

### Schedule data for planning

The example environment loads `data/rail-tashkent-samarkand.json` when the API and worker run from `backend/`. It contains 121 departures in both directions for November 23–29, 2026, including Afrosiyob, Jaloliddin Manguberdi, Sharq, Nasaf, and a night train. The source reports checking the railway booking site for that week. Service times and weekday rules were cross-checked against published corridor timetables. Check the railway booking page for current fares, seats, and schedule changes. [Dated timetable](https://atlasandroute.com/blog/uzbekistan-train-timetable) · [Corridor timetable](https://alluzbekistan.com/en/masofalar/toshkent-samarqand)

Set `SAMO_RAIL_TIMETABLE_PATH` in both environments to use an updated JSON timetable. The file has `source`, `source_url`, `checked_on`, optional `valid_from` (defaults to `checked_on`), `valid_through`, and a `departures` array. Each departure has `service_number`, `origin_id`, `destination_id`, `departure_at` and `arrival_at`. Use destination UUIDs from the API and ISO timestamps with the Uzbekistan local offset.

`SAMO_RAIL_WEEKLY_TIMETABLE_PATH` accepts the same source and date fields with a `services` array and an optional `valid_through` for rules with a known end date. Each service uses `service_number`, `origin_id`, `destination_id`, `weekdays` (ISO Monday is 1), `departure_time` in Uzbekistan local time, and `duration_minutes`. Samo calculates departures on demand and adds the duration, including when arrival falls on the following day. The example has no end date. The dated snapshot takes precedence wherever it covers the requested date, including when it lists no departures. Weekly results carry `data_status=recurring_schedule` and a date-check warning. Restart the API and worker after refreshing either file. If neither timetable covers a date, the API returns the operator link.

`SAMO_BUS_WEEKLY_TIMETABLE_PATH` uses the same weekly format. The bundled schedule has five daily services from Tashkent to Samarkand. Arrival times are estimates from the station's published journey duration. The reverse direction needs a current timetable. [Tashkent Bus Station](https://avtovokzal.uz/routes/1)

`SAMO_FLIGHT_TIMETABLE_PATH` uses the dated format and supports a `source_url` on individual departures. The bundled timetable covers November 23 through December 13, 2026, with a selection of direct flights by Uzbekistan Airways and Silk Avia in both directions. Refresh the JSON manually and restart the API and worker. Dates outside that window return the airport's schedule link. [Tashkent to Samarkand flight timetable](https://flyteam.jp/en/airline_route/tas_skd/flight_schedule/2026/12) · [Samarkand to Tashkent flight timetable](https://flyteam.jp/en/airline_route/skd_tas/flight_schedule/2026/12)

To refresh catalog hours, run `python -m samo.modules.places.import_hours hours.json` from `backend/`. Supply an array with `place_id` and `opening_hours` per record. The opening-hours object uses `opens_at`, `closes_at`, ISO `open_weekdays` (Monday is 1), `closed_dates`, optional `closing_overrides` and `entry_note`, `valid_through`, and `source` with `name`, `url`, `checked_on` and status `published_hours` or `verified`. The importer updates all supplied records in one transaction.

The planner omits known closures and can shift the day of a two-city transfer to a scheduled departure. It schedules up to one timed visit per day inside published hours and allows one hour after the scheduled arrival. Visits without sufficient timing data remain untimed. Saved trips retain timed visits, and a replan can replace a timed visit only with a venue published open for the same slot. Timetable data covers scheduled times. Local travel times and venue entry need separate verification.

## Accommodation

- `GET /api/v1/stays` requires a guest token and a `destination_id`. Filter by `kind` (`hotel`, `hostel`, or `guesthouse`) or repeat `amenities` to require several amenities. Send `nights` or both `check_in` and `check_out` to include a stay period. If you send both forms, they must agree. The checkout day does not count as a night. Use `limit` and `next_cursor` for pagination.
- `GET /api/v1/stays/{stay_id}?language=uz` requires a guest token and returns a localized description, address, coordinates where sourced, official website, amenities, and source links with review dates.

The directory reports room availability as unknown. A total budget filter requires `max_total_price`, `currency`, and a stay period. It matches listings with a published estimate in the requested currency. Samo multiplies the nightly estimate by the number of nights. Seed listings have no estimates, so a budget-filtered search is currently empty.

## Trip plan previews

After migrating the database, start the worker from `backend/` in a separate terminal using the same `.env` as the API.

```powershell
.venv/Scripts/python.exe -m samo.modules.planning.worker
```

The worker claims requests from PostgreSQL, retries temporary failures up to three attempts, and can recover expired leases after a worker restart. Pass `--once` to process one available request and exit. [PostgreSQL row locking](https://www.postgresql.org/docs/16/sql-select.html#SQL-FOR-UPDATE-SHARE)

1. Use a guest token and a unique `Idempotency-Key` header to send `POST /api/v1/plan-requests`. Provide `start_date`, `end_date`, `start_city_id`, and a `budget` with decimal `amount` and ISO `currency`. Add `preferred_city_ids`, `must_visit_place_ids`, `constraints`, or `option_count` as needed. Reuse the key when retrying the same request. Dates are inclusive and a trip can span up to 30 days.
2. Poll the returned `poll_url` at the suggested interval. Once its status is `completed`, call `GET /api/v1/plan-requests/{request_id}/options` with the same guest identity.
3. Read the warnings alongside the day-by-day activities, overnight candidates, any intercity options, and the budget breakdown. The planner returns up to three distinct previews. Catalog-only previews require verification of routes, hours, fares, prices, and availability. The preview does not reserve tickets or rooms.

Requests default to a 24-hour lifetime (`SAMO_PLAN_REQUEST_TTL_SECONDS`). Their options become inaccessible at expiry. The guest deletion route also deletes plan requests and their snapshots.

## Saved trips

1. Use a guest token and an `Idempotency-Key` to send `POST /api/v1/trips` with `plan_request_id`, `option_id`, and the option's `preview_token`. You can send an `accepted_warnings` array containing codes shown on the option.
2. The response includes the trip at version 1 and a `Location` header. Reuse the same key and payload to retrieve the saved trip on a retry. Each option can be saved once.
3. `GET /api/v1/trips` lists your trips newest first. Pass `limit` and use the returned `next_cursor` for the next page. `GET /api/v1/trips/{trip_id}` includes the itinerary, original plan input, budget, and warnings. `GET /api/v1/trips/{trip_id}/timeline` focuses on chronological days, ordered stops, overnight stays, and intercity transfers.

Saved trips keep their day and stop identifiers after the preview expires. Lodging, transport, and cost warnings stay attached to the saved itinerary. Deleting the guest session also deletes its trips.

`PATCH /api/v1/trips/{trip_id}` updates a trip's title or private note. For example, send `{"expected_trip_version":1,"title":"Samarkand weekend","note":"Meet outside the museum."}`. Omit a field to keep its value or send `null` to clear it. The title appears in the trip list and the note appears in trip details. Changes increment the trip version and leave the saved itinerary in place.

`GET /api/v1/trips/{trip_id}/briefing` returns one day of the owning guest's saved itinerary, the first remaining planned stop, source review dates, and warnings for that day. Pass an ISO `date` to choose a day. The default is today in `Asia/Tashkent` during the trip or the first day before it starts. For a completed trip, pass a saved trip date. The briefing checks planned stops against the latest hours in the local catalog and keeps saved visit times and transfers visible. Transport and accommodation details come from the saved itinerary.

To update a stop, send `PATCH /api/v1/trips/{trip_id}/stops/{stop_id}` with the guest token, `status` (`planned`, `completed`, or `skipped`), and `expected_trip_version` from the itinerary. Each status change advances the trip version and records when the change happened. Sending the current status with the current version leaves the version as-is. A 409 means the trip changed and the client should reload before retrying.

## Trip budgets

- `GET /api/v1/trips/{trip_id}/budget` returns the limit, category caps, saved itinerary estimates, and recorded expense totals by category and original currency. Counts identify unpriced nights, intercity transfers, and activities. Actual totals are empty until expenses are recorded.
- `PUT /api/v1/trips/{trip_id}/budget` replaces the limit and optional caps. Send your trip's `expected_trip_version`, a `limit` such as `{"amount":"600.00","currency":"USD"}`, and caps such as `{"lodging":"300.00","food":"150.00"}` in `category_caps`. Caps share the limit's currency. Omitting the caps clears them.

The budget starts at the amount requested when planning. Changing the limit leaves the saved estimates in their source currencies. Each budget change increments the trip version. A request to change a stale version returns 409.

### Recorded expenses

- `POST /api/v1/trips/{trip_id}/expenses` records an expense for the owning guest. Send an `Idempotency-Key` and a body such as `{"cost":{"amount":"65000.00","currency":"UZS"},"category":"food","spent_at":"2026-11-19T13:00:00+05:00","note":"Lunch"}`. Each key creates at most one expense on the trip. Retrying a key after deletion returns 409.
- `GET /api/v1/trips/{trip_id}/expenses` lists expenses in reverse recording order. Pass `limit` and the returned `next_cursor` to paginate.
- `PATCH /api/v1/trips/{trip_id}/expenses/{expense_id}` uses the expense's `expected_version` and one or more changed fields. Send `"note":null` to clear the note.
- `DELETE /api/v1/trips/{trip_id}/expenses/{expense_id}?expected_version=1` removes an expense from history and budget totals.

Expenses have their own versions. Actual totals use the recorded currencies and are shown separately from itinerary estimates.

## Trip revision proposals

1. With the planning worker running, send `POST /api/v1/trips/{trip_id}/replans` with a guest token, `Idempotency-Key`, and `base_trip_version`. Pass `stop_ids` for specific skipped stops, or omit it to consider all skipped stops. Use `locked_item_ids` to protect additional stops.
2. Poll the returned `Location` using `GET`. When processing completes, inspect the proposed replacements, warnings, and `can_apply`. Previews cover skipped stops on current or future days and use unused places in the same city. Stops with no eligible replacement are listed in `unhandled_stop_ids`.
3. To apply, send `POST /api/v1/trips/{trip_id}/replans/{replan_id}/apply` with an `Idempotency-Key` and `expected_trip_version`. The trip's current version must equal the preview's base version. The update creates new stop IDs for the replacements and saves the original stops in the applied change record. Completed stops, required visits, lodging, and transfers are preserved.

Replans expire on the same schedule as plan previews. Replacement hours, routes, and costs still require verification.

The same endpoints accept typed requests for delays, transport changes or disruptions, budget changes,
destination changes, trip length changes, and preference changes. The worker records the proposal
separately from the saved itinerary. Clients can show the old and proposed days, cost estimates,
warnings, and conflicts before offering confirmation. See the API guide for each reason's payload.

## Phrasebook

- `GET /api/v1/phrasebook/categories?language=uz` lists category names in Uzbek, Russian, or English. English is the default.
- `GET /api/v1/phrasebook` returns travel phrases with all three translations keyed by `uz`, `ru`, and `en`. The starter catalog fits in the default page. Use `category`, `limit`, and `next_cursor` for smaller pages.

Both endpoints are public. Clients can store the catalog for offline use and compare its `version` when refreshing. Keep existing phrase IDs stable and increase the version when changing catalog content.

## Recommendations and location guides

- `GET /api/v1/recommendations` ranks catalog places using the guest's onboarding city and interests. It honors excluded categories and supports the place catalog filters and cursor pagination. Suggestions include reason codes for each match.
- `GET /api/v1/guides/nearby` requires a guest token, `lat`, `lon`, and `consent_location=true`. It returns localized trigger titles, distances and geofence radii. `GET /api/v1/guides/{guide_id}?language=uz` returns the public story and reviewed sources. Guidance is text-based.
- Staff can publish curated places with `POST /api/v1/admin/places` and publish sourced stories attached to a place with `POST /api/v1/admin/guides`. These endpoints require a separate staff bearer token and record who created the content. Set `SAMO_ADMIN_TOKEN_HASHES` to a JSON object mapping staff IDs to the lowercase SHA-256 hashes of individual randomly generated tokens. Leave it unset to disable staff write access. Apply the latest Alembic migrations before serving these routes.

## Text assistant and translation

Configure `SAMO_LANGUAGE_PROVIDER_URL` with the full Chat Completions endpoint of a trusted provider supporting JSON mode. Also set `SAMO_LANGUAGE_PROVIDER_MODEL` and `SAMO_LANGUAGE_PROVIDER_KEY`. Set rate limits at ingress and a provider spend cap before enabling text services. The API bounds prompt length, concurrent calls per worker, and upstream duration. The provider receives the supplied text and language hints. Samo does not store these turns.

- `POST /api/v1/assistant/messages` accepts `text`, optional `language` and `destination_id`. It classifies place discovery requests, searches the Samo catalog using approved filters, and returns catalog records and `open_place` actions. Other requests receive a clarification prompt.
- `POST /api/v1/translations/turns` accepts `text`, `source_language` and `target_language` (`en`, `ru`, `uz`), and optional `context`. It rejects provider results that alter numeric spans. Both text endpoints require a guest token and return 503 when provider access is needed and unconfigured.

## Verify

Run `python -m ruff check .` and `python -m pytest` using the project virtual environment. Set `SAMO_TEST_DATABASE_URL` to an empty, dedicated PostgreSQL/PostGIS database to run the integration tests. They migrate the database and roll back the application schema after the suite.

## Routing architecture review

See [ROUTING_AUDIT_RU.md](ROUTING_AUDIT_RU.md) for the repository audit, OSRM
Route/Table/Trip/Nearest adapter, bounded scheduling, configuration, test evidence,
OpenFreeMap decision and pending FlightAware integration. Current endpoint inventory is 113 business REST + one payment webhook + two health checks.
See the routing section of [API_GUIDE_RU.md](API_GUIDE_RU.md) for concrete mobile examples.
