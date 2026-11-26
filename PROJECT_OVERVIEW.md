# 🧭 Samo — Silk Road Travel Companion & Operations Platform

> **An AI-native travel ecosystem for exploring Uzbekistan along the historic Silk Road** (Tashkent, Samarkand, Bukhara, Khiva).

---

## 1. The Idea & Vision

Traveling through Uzbekistan's Silk Road cities offers rich history, architecture, and bazaar culture—but international and domestic travelers often face fragmented transit schedules, language barriers, and static guidebooks.

**Samo** solves this by combining:
1. **An AI Travel Companion** with an expressive animated mascot (**Humo**), real-time voice storytelling, and a live **Bazaar Translator**.
2. **Smart Trip & Route Planning** backed by curated local knowledge (150+ Uzbekistan landmarks and cultural sites) and real transit schedules (rail, bus, flight).
3. **A Two-Sided Local Ecosystem** connecting travelers with verified local businesses (restaurants, artisans, venues, hotels) through a dedicated **Partner Portal** and **Staff Admin Console**.

---

## 2. Core Experience & Features

### 📱 Traveler Mobile App (`mobile/`)
- **Interactive Voice Storytelling:** Conversational AI guide that narrates history and cultural context as you explore landmarks.
- **Humo Mascot:** Expressive companion with emotion/state feedback (`happy`, `listening`, `thinking`, `talking`, `skeptical`, `annoyed`) and custom animations (`mascot_animation/`).
- **3D Map & Multi-Day Routes:** Spatial exploration and structured multi-day itineraries across Tashkent, Samarkand, Bukhara, and Khiva.
- **Real-Time Bazaar Translator:** On-the-spot translation designed for markets, bargaining, and everyday local interactions.

### 🧠 AI Core & Voice Engine (`samo_ai/`)
- **RAG Knowledge Base:** Retrieval-Augmented Generation over 150+ curated Uzbekistan places, historical facts, and cultural notes (`data_uzb_places/`).
- **NLP & Routing:** Language detection, text normalization, bearing/direction awareness, and intent routing (`nlp/`).
- **Tool Calling:** Integrated tools for itinerary generation, place lookup, partner recommendations, route planning, and storytelling (`tools/`).
- **Voice Pipeline:** Streaming ASR (speech-to-text) and TTS (text-to-speech) with voice caching (`voice/`).
- **Mascot Emotion Engine:** Dynamically maps conversation state and context to Humo's expressions (`chat/mascot.py`).

### ⚙️ Core Backend API (`backend/`)
- **Catalog & Geospatial Data:** Landmark catalog, editorial content, place photos, and PostGIS-backed location queries.
- **Transit & Scheduling:** Weekly and point-to-point rail, bus, and flight schedules (e.g., Tashkent–Samarkand).
- **Guest Sessions & Trips:** Trip planning, saved history, and session management.
- **Partner & Operations APIs:** Backend support for partner venues, offers, and review workflows.

### 🏪 Partner Portal (`partner/`)
- **Self-Serve Business Management:** Local businesses can manage their venue profiles, menus, and promotional offers.
- **Billing & Operations:** Integrated partner SaaS workflows.

### 🛠️ Staff Admin Console (`admin/`)
- **Catalog Curation:** Edit places, guides, and transit stations.
- **Moderation & QA:** Manage the review queue and editorial quality across the platform.

---

## 3. Monorepo Architecture

| Directory | Component | Tech Stack | Purpose |
| :--- | :--- | :--- | :--- |
| `mobile/` | **Traveler Mobile App** | React Native, Expo, TypeScript | Consumer-facing travel companion app |
| `backend/` | **Core Backend API** | Python, FastAPI, SQLAlchemy, Alembic, PostGIS | Central API, transit data, trips, and partner/admin endpoints |
| `samo_ai/` | **AI Core & Voice Engine** | Python, RAG, LLM, ASR/TTS | Conversational AI, voice streaming, mascot state, and tools |
| `admin/` | **Staff Admin Console** | Vite, React, TypeScript + FastAPI Proxy | Internal operations and content moderation |
| `partner/` | **Partner Portal** | Vite, React, TypeScript + FastAPI Proxy | Local business onboarding, menus, and offers |
| `data_uzb_places/` | **Place Knowledge Base** | Excel / Markdown datasets | Curated database of Uzbekistan landmarks |
| `uz-hotels-dataset/` | **Hotel Dataset** | Structured dataset | Accommodation data for Uzbekistan |
| `mascot_animation/` | **Mascot Assets** | Animation assets | Visual assets for the Humo mascot |

---

## 4. Local Development & Ports

| Service | Command | Default Port |
| :--- | :--- | :--- |
| **Core Backend** | `cd backend && python -m uvicorn samo.main:app --reload --port 8000` | `8000` |
| **Admin Proxy** | `cd admin/backend && python -m uvicorn samo_admin.main:app --reload --port 8001` | `8001` |
| **Partner Proxy** | `cd partner/backend && python -m uvicorn samo_partner.main:app --reload --port 8002` | `8002` |
| **Admin / Partner UI** | `npm run dev` (inside `admin/frontend` or `partner/frontend`) | Vite default (`5173`) |
| **Mobile App** | `cd mobile && npx expo start` | Expo dev server |
| **Samo AI CLI** | `cd samo_ai && python -m samo_ai.cli` | CLI |
