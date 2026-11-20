# Samo admin console

The staff console for the Samo API: catalog editing (places, guides, stations, experiences), photo, audio and offline pack uploads, place imports, partner status, the review queue, translation feedback and the audit log. Every screen uses the staff operations described in [../backend/API_GUIDE_RU.md](../backend/API_GUIDE_RU.md).

```
admin/
├── frontend/   Vite + React + TypeScript single-page app
└── backend/    FastAPI service that serves the built app and forwards /api/v1 to the Samo API
```

The browser only ever talks to the admin backend's own address, so the Samo API needs no CORS setup. The admin backend forwards each `/api/v1/...` request, including the staff token, unchanged.

## Requirements

- Node.js 20 or later
- Python 3.11 or later
- A staff token for the Samo API. Tokens are configured on the API with `SAMO_ADMIN_TOKEN_HASHES`. Read-only staff IDs are currently refused on every admin route.

## Run locally

Start the admin backend. By default it forwards to the hosted API on Railway; set `SAMO_ADMIN_UPSTREAM_URL` in `admin/backend/.env` to use a local Samo API instead (for example `http://127.0.0.1:8000`).

```sh
cd admin/backend
python3 -m venv .venv
.venv/bin/python -m pip install -e ".[dev]"
cp .env.example .env
.venv/bin/python -m uvicorn samo_admin.main:app --host 127.0.0.1 --port 8001 --reload
```

In a second terminal, start the frontend:

```sh
cd admin/frontend
npm install
npm run dev
```

Open http://127.0.0.1:5173 and sign in with a staff token.

In development the console calls the hosted Samo API directly, as set by `VITE_API_BASE_URL` in `frontend/.env.development`. The API allows `http://localhost:5173` and `http://127.0.0.1:5173` through its `SAMO_CORS_ORIGINS` setting, so for this mode you only need the frontend running. Remove that line to go through the admin backend on port 8001 instead; set `ADMIN_API_PROXY` to point Vite's proxy elsewhere.

## Production

Build the frontend, then run only the admin backend. It serves `frontend/dist` and forwards API calls from the same address.

```sh
cd admin/frontend && npm run build
cd ../backend && .venv/bin/python -m uvicorn samo_admin.main:app --host 0.0.0.0 --port 8001
```

Serve it over HTTPS: the staff token travels in the `Authorization` header.

## API types

`frontend/src/api/schema.d.ts` is generated from the live OpenAPI schema. Regenerate it after the API changes:

```sh
cd admin/frontend
npm run gen:api
```

The generator needs TypeScript 5, so the script runs it with its own copy rather than the project's TypeScript 7.

## Checks

```sh
cd admin/frontend && npx tsc -b && npm run lint && npm run build
cd admin/backend && .venv/bin/python -m pytest && .venv/bin/python -m ruff check .
```

## What the API does not support yet

The console shows these limits instead of hiding them:

- The review queue has no approve or reject operation.
- The admin list of places and guides returns only titles, version and status. Descriptions, sources and hours come from the public detail, which exists only for published records, so drafts open with those sections empty.
- There is no staff route to list a guide's existing recordings; the audio panel shows uploads made in the current session.
- Usage figures for AI and routing are fixed zeros.
- Stations and experiences are saved without a version check, and neither can be deleted.
- Import jobs cannot be listed, so the console remembers jobs started in the same browser.
