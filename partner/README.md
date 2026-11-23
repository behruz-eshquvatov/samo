# Samo partner portal

The portal for businesses listed on Samo, such as chaikhanas, shops and tour agencies. A partner can see their business account, suggest changes to their venue for review, create and edit offers, keep a menu, see how often travelers saw and visited them, and check their plan and invoices. Every screen uses the `/partner` operations described in [../backend/API_GUIDE_RU.md](../backend/API_GUIDE_RU.md).

```
partner/
├── frontend/   Vite + React + TypeScript single-page app (dev port 5174)
└── backend/    FastAPI service that serves the built app and forwards /api/v1 to the Samo API
```

It shares its styles, UI components, API client and generated API types with [../admin](../admin). Keep the copies in step when changing them.

## Signing in

Partners sign in with a partner staff token, separate from the admin's staff tokens. The API matches the SHA-256 of the token against `partner_staff.token_hash`. The API has no operation yet to create a partner, link a venue or issue a token, so these rows are added directly in the database for now. A suspended partner cannot sign in.

## Run locally

```sh
cd partner/frontend
npm install
npm run dev
```

Open http://127.0.0.1:5174. In development Vite forwards `/api/v1` to the hosted Samo API, so this port needs no CORS entry. Set `PARTNER_API_PROXY` to use the partner backend (port 8002) or a local API instead.

To run the partner backend:

```sh
cd partner/backend
python3 -m venv .venv
.venv/bin/python -m pip install -e ".[dev]"
cp .env.example .env
.venv/bin/python -m uvicorn samo_partner.main:app --host 127.0.0.1 --port 8002 --reload
```

## Production

Build the frontend, then run only the partner backend. It serves `frontend/dist` and forwards API calls from the same address. Serve it over HTTPS.

```sh
cd partner/frontend && npm run build
cd ../backend && .venv/bin/python -m uvicorn samo_partner.main:app --host 0.0.0.0 --port 8002
```

## Checks

```sh
cd partner/frontend && npx tsc -b && npm run lint && npm run build
cd partner/backend && .venv/bin/python -m pytest && .venv/bin/python -m ruff check .
```

## Known gaps in the API

The portal works around these and tells partners plainly where something is not connected:

- No way to onboard a business: no operation creates partners, venues or partner tokens.
- Offers: `PATCH /partner/offers/{id}` accepts a `status`, so a partner could set their own offer to `active` and skip review. The portal never sends `status`. Editing a live offer also does not send it back to review.
- Opening a venue's plan creates a Standard, active subscription if none exists.
- The menu a partner saves is stored on the venue, but the public `/places/{id}/menu` lists only catalog dish tags, so travelers do not see it.
- Venue details show the English name and description only, and the address is always empty.
- Checkout and billing-portal links are placeholders, so plan changes and card updates are shown as not connected.
- Offers wait in the admin review queue, which has no approve or reject operation.
