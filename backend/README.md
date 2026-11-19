# Samo backend

The FastAPI backend provides anonymous guest onboarding and place discovery in Tashkent and Samarkand, with Uzbek, Russian, and English catalog labels. Swagger UI shows the current API at `/docs`.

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

On macOS or Linux, use `cp` and `.venv/bin/python`. Set `SAMO_DATABASE_URL` in `.env` if your database connection differs from the example. If the migration role lacks permission to enable PostGIS, have a database administrator run `CREATE EXTENSION IF NOT EXISTS postgis` in the Samo database before migrating. `GET /health/live` checks the process, and `GET /health/ready` checks access to the migrated guest and place tables. The explicit event loop supports Psycopg on Windows. [Psycopg async documentation](https://www.psycopg.org/psycopg3/docs/advanced/async.html)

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
- `GET /api/v1/places/nearby?lat=41.32677&lon=69.23506&radius_m=2000&consent_location=true` requires a guest access token. It applies the same browse filters and ranks matches by straight-line distance, with a maximum radius of 20 km.

For list endpoints, pass `limit` and use the returned `next_cursor` unchanged with the same filters and search position. For nearby requests, the backend uses coordinates only to run the search and marks responses `no-store`. Keep query strings out of ingress access logs and tracing, and use Uvicorn’s `--no-access-log` as shown above.

## Verify

Run `python -m ruff check .` and `python -m pytest` using the project virtual environment. Set `SAMO_TEST_DATABASE_URL` to an empty, dedicated PostgreSQL/PostGIS database to run the integration tests. They migrate the database and roll back the application schema after the suite.
