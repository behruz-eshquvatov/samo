# Samo backend

The first backend increment provides a FastAPI application, PostgreSQL migrations, public metadata for Tashkent and Samarkand, and anonymous guest onboarding in Uzbek, Russian, and English. Swagger UI shows the current API at `/docs`.

## Run locally

Use Python 3.11 or later and a local PostgreSQL database. For example, this command starts PostgreSQL in Docker with local development credentials.

```sh
docker run --rm --name samo-db -e POSTGRES_USER=samo -e POSTGRES_PASSWORD=samo -e POSTGRES_DB=samo -p 127.0.0.1:5432:5432 -d postgres:16
```

From the repository root, set up the application.

```powershell
cd backend
python -m venv .venv
Copy-Item .env.example .env
.venv/Scripts/python.exe -m pip install -e ".[dev]"
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m uvicorn samo.main:app --loop asyncio:SelectorEventLoop --reload
```

On macOS or Linux, use `cp` and `.venv/bin/python`. Set `SAMO_DATABASE_URL` in `.env` if your PostgreSQL connection differs from the example. `GET /health/live` checks the process, and `GET /health/ready` checks access to the migrated guest table. The explicit event loop supports Psycopg on Windows. [Psycopg async documentation](https://www.psycopg.org/psycopg3/docs/advanced/async.html)

## Guest flow

1. Call `POST /api/v1/guest-sessions` and save both returned credentials in device secure storage.
2. Call `GET /api/v1/destinations` to pick a starting city. Send `PUT /api/v1/onboarding` with the city ID, language, budget, and either both travel dates or a duration. A supplied date range counts both arrival and departure days. Keep the nickname on the device.
3. Send `Authorization: Bearer <access_token>` on guest routes. When access expires, send `{"refresh_token":"..."}` to `POST /api/v1/guest-sessions/refresh` and replace both credentials. Serialize refreshes on the client because each refresh credential can be used once.
4. Call `DELETE /api/v1/guest-sessions/current` to delete the session and its onboarding data.

The local defaults are a 15-minute access credential and a fixed 30-day session. Expired sessions stop authenticating. For a hosted environment, schedule `DELETE FROM guest_sessions WHERE expires_at <= now()` in PostgreSQL to remove expired rows, set `SAMO_DOCS_ENABLED=false` to disable public API documentation, and configure HTTPS and request limits at ingress.

## Verify

Run `python -m ruff check .` and `python -m pytest` using the project virtual environment. Set `SAMO_TEST_DATABASE_URL` to an empty, dedicated PostgreSQL test database to run the database tests. They migrate the test database and roll the migration back after the suite.

The next increment can add the place catalog and PostGIS nearby search, followed by transport and stay providers and trip planning. Destination responses report coverage only for implemented data.
