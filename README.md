# RailView — 2D Indian Railways Coach Explorer & Segment Reservation Engine

RailView is a 2D-first Indian Railways seat-booking and coach-layout engine built with **FastAPI**, **SQLAlchemy 2.0**, **PyJWT**, and **React 18 + TypeScript + Tailwind CSS**.

Instead of treating train seats as simple booleans, RailView models **multi-stop segment inventory** (`ex_from < req_to AND ex_to > req_from`), enforces **ACID row-level locking** under concurrent traffic, renders accurate bay-by-bay Indian Railways coach blueprints (`1A`, `2A`, `3A`/`3E`, `SL`, `CC`/`EC`), and exposes **3D-ready spatial coordinates** (`bay`, `side`, `tier`, `position_in_bay`) on every berth for future v2 visualization.

---

## Key Capabilities

- **Dynamic Train Search & Cache-Aside Pipeline:** Search 14 pre-seeded iconic Indian trains (`12952` Mumbai Rajdhani, `22436` Vande Bharat, `12627` Karnataka Express, `12002` Shatabdi, etc.) with automatic fallback from `SQL → RailRadar API (optional) → backend/data/seed_trains.json`.
- **Accurate 2D Coach Blueprints:**
  - `3A` / `3E` / `SL`: 9 bays × 8 berths (`LB`, `MB`, `UB` + `SL`, `SU`) with aisle track, window edge markers, emergency exit bays, and washroom-end indicators.
  - `2A`: 7 full bays × 6 + Bay 8 half-bay × 4 (46 berths).
  - `1A`: 5 lockable compartments (`Coupe A` + `Cabins B–E`, 18 berths).
  - `CC` / `EC`: 16 rows (`3+2` seating across central aisle, 78 seats).
- **Tier Filtering & Quick Real-Seat Lookup:** Dim non-matching tiers (`All | Lower | Middle | Upper`) while keeping spatial geometry intact, or look up any ticket's berth rules via `GET /api/coaches/lookup`.
- **Multi-Stop Segment Reuse:** Book Seat 15 for `Stop 1 → Stop 3` (`NDLS → RTM`), switch the journey selector to `Stop 3 → Stop 6`, and see Seat 15 immediately turn `AVAILABLE`.
- **Two-Stage Holds & ACID Concurrency:** 5-minute temporary seat holds (`seat_locks`) + transactional confirmation (`SELECT ... FOR UPDATE` on MySQL/Postgres, coach-keyed `RLock` on SQLite) verified with a live **20-Request Race Simulator** (`1 Confirmed`, `19 × 409 Conflict`).
- **JWT Auth, My Bookings & Cancellation:** `bcrypt` password hashing, `HS256` JWT tokens, 1-click Demo Traveler login (`demo@railview.in`), ownership checks (`403` on foreign cancel), and instant inventory restoration on cancellation.
- **Smart Group Recommender:** Scores single bays and adjacent bay pairs for group size, senior-citizen lower berths, washroom avoidance, and side-berth preference.

---

## Architecture

```text
React 18 + Vite + Tailwind + Zustand (frontend/)
        │  REST / JSON + Bearer JWT
        ▼
FastAPI + SQLAlchemy 2.0 (backend/)
  ├── routers/auth.py      (register, login, demo, me)
  ├── routers/trains.py    (search, cache-aside route + rake)
  ├── routers/coaches.py   (3D-ready /layout, stateless /lookup)
  └── routers/bookings.py  (hold, confirm, my, cancel, recommend, simulate-race)
        │
        ▼
SQLite (local zero-config) │ MySQL 8.0 / PostgreSQL (production)
```

---

## Quick Start (Local Development)

### 1. Backend
```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```
- Swagger UI: `http://127.0.0.1:8000/docs`
- Pre-seeded Demo Login: `demo@railview.in` / `demo1234`

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
- App URL: `http://127.0.0.1:5173` (Vite proxies `/api/*` to `http://127.0.0.1:8000`).

### 3. Run Automated Tests (`pytest`)
```bash
PYTHONPATH=backend backend/.venv/bin/pytest -v backend/tests
```
Covers JWT auth & `403` ownership (`test_auth.py`), coach template geometry (`test_coach_templates.py`), segment-overlap & cancellation (`test_segment_overlap.py`), and 20-thread concurrent booking locking (`test_concurrency.py`).

---

## API Overview

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Create user account |
| `POST` | `/api/auth/login` | Public | Sign in with email/password |
| `POST` | `/api/auth/demo` | Public | 1-click Demo Traveler JWT |
| `GET` | `/api/auth/me` | JWT | Current user profile |
| `GET` | `/api/trains/search?q=` | Public | Autocomplete trains |
| `GET` | `/api/trains/{number}` | Public | Stops, rake & live counts |
| `GET` | `/api/trains/{number}/coaches/{code}/layout` | Optional JWT | 3D-ready seats + segment status |
| `GET` | `/api/coaches/lookup?coach_type=3A&seat_number=47` | Public | Stateless berth metadata lookup |
| `POST` | `/api/bookings/hold` | JWT | 5-minute temporary lock |
| `DELETE` | `/api/bookings/hold` | JWT | Release owned hold |
| `POST` | `/api/bookings/confirm` | JWT | ACID booking confirmation (PNR) |
| `GET` | `/api/bookings/my` | JWT | Authenticated user's PNRs |
| `POST` | `/api/bookings/{pnr}/cancel` | JWT | Cancel owned PNR (`403` if not owner) |
| `POST` | `/api/bookings/recommend` | Public | Top 3 group seat clusters |
| `POST` | `/api/bookings/simulate-race` | JWT | 20-thread concurrency test |

---

## Deployment

- **Vercel Services (Full-Stack Monorepo):** Root [vercel.json](vercel.json) routes `/api/(.*)` to `backend/app.main:app` and `/(.*)` to the Vite `frontend/` build. Set `JWT_SECRET_KEY`, `DATABASE_URL` (MySQL 8.0 or Postgres such as Neon), and optionally `RAIL_API_URL` (`https://api.railradar.in`) + `RAIL_API_KEY`.
- **Render (Backend) + Vercel (Frontend):** Use [render.yaml](render.yaml) for the FastAPI service and set `VITE_API_BASE_URL` on the Vercel frontend project.
