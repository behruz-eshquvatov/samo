# Samo

Samo is a travel companion for exploring Uzbekistan's Silk Road cities. Travellers can discover landmarks on a map, plan routes across several days, and ask Humo, the app's AI voice guide, about places they visit.

[Live site](https://samo-system32.up.railway.app/)

## Purpose

Samo brings trip planning and local storytelling into one app. It helps travellers decide where to go and learn about a place while they're there.

## My contribution

I worked on the FastAPI backend that supplies landmark and transit data for route planning. My role focused on the backend services that the travel app uses to retrieve places and plan trips.

## How the AI voice guide works

When a traveller asks Humo a question, the voice service transcribes the audio into text. It retrieves relevant material from a curated collection of Uzbek landmarks, history, and cultural notes, then uses that context to generate an answer. Text-to-speech turns the answer into audio and streams it back to the app.

## Tech stack

- **Backend:** Python, FastAPI, SQLAlchemy, PostGIS
- **Mobile:** React Native, Expo, TypeScript
- **Admin and partner portals:** React, TypeScript, Vite
- **Voice guide:** Speech-to-text, retrieval-augmented generation, streaming text-to-speech

## 📁 Monorepo Structure

| Directory | Component | Technology | Description |
| :--- | :--- | :--- | :--- |
| **[`mobile/`](mobile/)** | **Mobile App** | React Native, Expo, TypeScript | Traveler companion app: interactive voice storytelling, 3D map, multi-day routes, and real-time Bazaar translator. |
| **[`backend/`](backend/)** | **Core Backend API** | FastAPI, SQLAlchemy, PostGIS | Central API service: landmark catalog, transit schedules, guest sessions, and partner SaaS operations. |
| **[`samo_ai/`](samo_ai/)** | **AI Core & Voice Engine** | Python, RAG, ASR / TTS | AI engine: mascot emotion engine, RAG knowledge for 150+ Uzbekistan places, and voice streaming pipeline. |
| **[`admin/`](admin/)** | **Staff Admin Console** | Vite + React + TS, FastAPI Proxy | Operations console for editing catalog places, guides, stations, and managing the review queue. |
| **[`partner/`](partner/)** | **Partner Portal** | Vite + React + TS, FastAPI Proxy | Portal for local businesses: venues, menus, promotional offers, and billing. |
| **[`data_uzb_places/`](data_uzb_places/)** | **Place Knowledge Base** | Excel / Markdown datasets | Curated databases of Uzbekistan landmarks and cultural sites. |

---

## ⚡ Quick Start

### Mobile App (Traveler Companion)
```bash
cd mobile
npm install
npx expo start
```

### Core Backend Service
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate | macOS/Linux: source .venv/bin/activate
pip install -e .
alembic upgrade head
python -m uvicorn samo.main:app --reload --port 8000
```

### Samo AI Engine
```bash
cd samo_ai
pip install -r requirements.txt
python -m samo_ai.cli
```

### Staff Admin Console
```bash
# Frontend
cd admin/frontend && npm install && npm run dev
# Backend proxy (port 8001)
cd admin/backend && python -m uvicorn samo_admin.main:app --reload --port 8001
```

### Partner Portal
```bash
# Frontend
cd partner/frontend && npm install && npm run dev
# Backend proxy (port 8002)
cd partner/backend && python -m uvicorn samo_partner.main:app --reload --port 8002
```
