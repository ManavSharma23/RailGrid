# RailView — 2D Indian Railways Coach Explorer & Segment Reservation Engine

[![Python 3.11+](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![SQLAlchemy 2.0](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00)](https://www.sqlalchemy.org/)
[![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

**RailView** is a 2D-first Indian Railways seat-booking and coach-layout engine built with **FastAPI**, **SQLAlchemy 2.0**, **PyJWT**, and **React 18 + TypeScript + Tailwind CSS**.

Instead of treating train seats as simple booleans, RailView models **multi-stop segment inventory** (`ex_from < req_to AND ex_to > req_from`), enforces **ACID row-level locking** under concurrent traffic, renders accurate bay-by-bay Indian Railways coach blueprints (`1A`, `2A`, `3A`/`3E`, `SL`, `CC`/`EC`), and exposes **3D-ready spatial coordinates** (`bay`, `side`, `tier`, `position_in_bay`) on every berth for future v2 visualization.

<!--
Add 2 screenshots in docs/assets/ and uncomment:
![RailView 2D Coach Blueprint](docs/assets/coach-blueprint.png)
![Race Condition Simulator](docs/assets/race-simulator.png)
-->

---

## Tech Stack

| Layer | Technology | Role in RailView |
| :--- | :--- | :--- |
| **Backend Framework** | Python 3.11+, FastAPI | Async REST API, Pydantic request/response validation, OpenAPI Swagger docs |
| **ORM & Database** | SQLAlchemy 2.0, MySQL 8.0 / PostgreSQL (Prod), SQLite (Local) | Relational modeling, interval overlap queries, transactional locking |
| **Auth & Security** | PyJWT (`HS256`), `bcrypt` | Stateless JWT bearer auth, password hashing, strict PNR ownership enforcement |
| **Frontend & State** | React 18, TypeScript, Vite, Zustand | Interactive 2D coach map, tier filtering, seat inspector, global booking state |
| **Styling** | Tailwind CSS | High-contrast transit-timetable UI with responsive bay blueprints |
| **Testing** | `pytest` | Auth/ownership tests, coach layout geometry checks, interval math, 20-thread race tests |
| **Deployment** | Vercel (Frontend / Full-Stack Monorepo), Render (Backend), Neon / Managed MySQL | Zero-config static + API routing and managed production SQL |

---

## Key Capabilities

- **Dynamic Train Search & Cache-Aside Pipeline:** Search 14 pre-seeded iconic Indian trains (`12952` Mumbai Rajdhani, `22436` Vande Bharat, `12627` Karnataka Express, `12002` Shatabdi, etc.) with automatic fallback from `SQL → RailRadar API (optional) → backend/data/seed_trains.json`.
- **Accurate 2D Coach Blueprints:**
  - `3A` / `3E` / `SL`: 9 bays × 8 berths (`LB`, `MB`, `UB` + `SL`, `SU`) with aisle track, window edge markers, emergency exit bays, and washroom-end indicators.
  - `2A`: 7 full bays × 6 + Bay 8 half-bay × 4 (46 berths).
  - `1A`: 5 lockable compartments (`Coupe A` + `Cabins B–E`, 18 berths).
  - `CC` / `EC`: 16 rows (`3+2` seating across central aisle, 78 seats).
- **Tier Filtering & Quick Real-Seat Lookup:** Dim non-matching tiers with live coach-aware counts (`All | Lower | Middle | Upper | Side`, omitting `Middle` on `2A`/`1A` and hiding berth pills on `CC`) while keeping spatial geometry intact, or look up any ticket's berth rules via `GET /api/coaches/lookup`.
- **Multi-Stop Segment Reuse:** Book Seat 15 for `Stop 1 → Stop 3` (`NDLS → RTM`), switch the journey selector to `Stop 3 → Stop 6`, and see Seat 15 immediately turn `AVAILABLE`.
- **Two-Stage Holds & ACID Concurrency:** 5-minute temporary seat holds (`seat_locks`) + transactional confirmation (`SELECT ... FOR UPDATE` on MySQL/Postgres, coach-keyed `RLock` on SQLite) verified with a live **20-Request Race Simulator** (`1 Confirmed`, `19 × 409 Conflict`).
- **JWT Auth, My Bookings & Cancellation:** `bcrypt` password hashing, `HS256` JWT tokens, 1-click Demo Traveler login (`demo@railview.in`), ownership checks (`403` on foreign cancel), and instant inventory restoration on cancellation.
- **Smart Group Recommender:** Scores single bays and adjacent bay pairs for group size, senior-citizen lower berths, washroom avoidance, and side-berth preference.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend — React 18 + Vite + Tailwind + Zustand"]
        UI["2D Coach Blueprint & Rake Strip"]
        Store["Zustand Store (Auth, Active Segment, Holds)"]
        Sim["20-Thread Race Simulator UI"]
    end

    subgraph API["Backend — FastAPI + SQLAlchemy 2.0"]
        AuthR["routers/auth.py\n(register, login, demo, me)"]
        TrainR["routers/trains.py\n(search, route, rake)"]
        CoachR["routers/coaches.py\n(3D-ready /layout, /lookup)"]
        BookR["routers/bookings.py\n(hold, confirm, cancel, recommend, simulate-race)"]

        LayoutEng["Programmatic Coach\nLayout Engine"]
        LockSvc["Booking & Concurrency\nService (ACID Locks)"]
        RecSvc["Smart Group\nRecommender"]
        CacheSvc["Cache-Aside\nTrain Loader"]
    end

    subgraph Data["Persistence & External Fallback"]
        DB[("SQL Database\nSQLite Local / MySQL 8.0 or Postgres Prod")]
        ExtAPI["RailRadar API\n(Optional Live Fetch)"]
        Seed["backend/data/seed_trains.json\n(14 Iconic Trains)"]
    end

    UI --> Store
    Sim --> Store
    Store -->|"REST / JSON + Bearer JWT"| AuthR & TrainR & CoachR & BookR

    AuthR --> DB
    TrainR --> CacheSvc
    CoachR --> LayoutEng
    CoachR --> DB
    BookR --> LockSvc
    BookR --> RecSvc

    LockSvc -->|"SELECT ... FOR UPDATE / RLock"| DB
    RecSvc --> DB
    CacheSvc -->|"1. Check Cache"| DB
    CacheSvc -.->|"2. Cache Miss (Optional)"| ExtAPI
    CacheSvc -.->|"3. Offline Fallback"| Seed
```

---

## How It Works Under the Hood

### 1. Multi-Stop Segment Inventory Math
A single physical berth on a train can be sold multiple times along the same journey as long as no two passengers occupy overlapping station legs. Every station on a train route has an ordered sequence number (`stop_seq`: `1, 2, 3, ...`).

A requested segment `[req_from, req_to]` conflicts with an existing booking or active hold `[ex_from, ex_to]` **if and only if**:

```sql
ex_from < req_to AND ex_to > req_from
```

```text
Stations:   Stop 1 (NDLS) ──── Stop 2 (KOTA) ──── Stop 3 (RTM) ──── Stop 4 (BRC) ──── Stop 6 (MMCT)
Seat 15:    [========= Passenger A (1 → 3) =========]
                                                    [========= Passenger B (3 → 6) =========]
                                                    ▲
            Overlap check: 1 < 6 (True) AND 3 > 3 (False)  ──▶  NO CONFLICT (Seat Reused!)

            Passenger C tries (2 → 4):
            Overlap check: 1 < 4 (True) AND 3 > 2 (True)   ──▶  409 CONFLICT
```

Because the inequality is strict (`<` and `>`), Passenger A alighting at Stop 3 immediately frees Seat 15 for Passenger B boarding at Stop 3—maximizing seat utilization without storing redundant per-leg boolean rows.

---

### 2. Two-Stage Hold & ACID Concurrency Control
To prevent race conditions when multiple users try to book the exact same berth simultaneously, RailView uses a two-stage reservation flow backed by database-level locking:

1. **Stage 1 — Soft Lock (`POST /api/bookings/hold`):** Acquires a 5-minute TTL hold in `seat_locks` scoped to `(train, date, coach, seat, from_seq, to_seq)` so the user can fill in passenger details uninterrupted. Expired locks are ignored/purged before checking conflicts.
2. **Stage 2 — Transactional Confirm (`POST /api/bookings/confirm`):** Opens a single ACID transaction, acquires a row-level lock (`SELECT ... FOR UPDATE` on MySQL/PostgreSQL, or a coach-keyed `RLock` on SQLite), re-verifies no overlapping confirmed booking or foreign active hold exists, writes the confirmed PNR booking, and clears the temporary lock atomically.

```mermaid
sequenceDiagram
    autonumber
    participant T1 as User / Thread 1
    participant T2 as User / Thread 2..20
    participant API as FastAPI Booking Service
    participant DB as SQL Database (ACID Tx)

    par 20 Simultaneous Requests for Seat 1
        T1->>API: POST /api/bookings/confirm (Seat 1, Stop 1 to 6)
        T2->>API: POST /api/bookings/confirm (Seat 1, Stop 1 to 6)
    end

    API->>DB: BEGIN + Acquire Lock (SELECT ... FOR UPDATE / RLock)
    Note over DB: Thread 1 acquires lock first, Threads 2..20 wait

    API->>DB: Check overlapping bookings and foreign seat_locks
    DB-->>API: 0 overlaps found
    API->>DB: INSERT confirmed booking (PNR) + DELETE hold + COMMIT
    API-->>T1: 201 Created (PNR Confirmed)

    Note over DB: Lock released, Threads 2..20 proceed sequentially
    API->>DB: Check overlapping bookings for Thread 2..20
    DB-->>API: 1 overlap found (Thread 1 PNR)
    API->>DB: ROLLBACK
    API-->>T2: 409 Conflict (Seat already booked for this segment)
```

You can trigger this exact sequence live from the UI via **`POST /api/bookings/simulate-race`**, which fires 20 concurrent threads against a single seat and reports `1 Confirmed` and `19 × 409 Conflict`.

---

### 3. Programmatic Coach Layout Engine & 3D-Ready Spatial Payload
Rather than manually hardcoding seat maps per train, RailView computes every coach deterministically from its Indian Railways class rules (`1A`, `2A`, `3A`/`3E`, `SL`, `CC`/`EC`):

| Coach Type | Geometry | Total Berths / Seats | Berth / Seat Codes |
| :--- | :--- | :---: | :--- |
| **`3A` / `3E` / `SL`** | 9 full bays × 8 berths | 72 | `LB`, `MB`, `UB` (main) + `SL`, `SU` (side) |
| **`2A`** | 7 full bays × 6 + Bay 8 half-bay × 4 | 46 | `LB`, `UB` (main) + `SL`, `SU` (side) |
| **`1A`** | 5 lockable compartments (`Coupe A` + `Cabins B–E`) | 18 | `LB`, `UB` |
| **`CC` / `EC`** | 16 rows × `3+2` across central aisle | 78 | Window, Middle, Aisle |

Every seat returned by `GET /api/trains/{number}/coaches/{code}/layout` includes **3D-ready coordinates** so a future Three.js / WebGL renderer can plug straight into the existing backend without schema changes:

```json
{
  "seat_number": 47,
  "berth_type": "SL",
  "bay": 6,
  "side": "SIDE",
  "tier": "LOWER",
  "position_in_bay": 7,
  "near_washroom": false,
  "is_emergency_bay": true,
  "status": "AVAILABLE"
}
```

---

### 4. Conceptual Data Model

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : owns
    USERS ||--o{ SEAT_LOCKS : holds
    TRAINS ||--|{ TRAIN_STOPS : follows
    TRAINS ||--|{ TRAIN_COACHES : comprises
    TRAIN_COACHES ||--o{ BOOKINGS : contains
    TRAIN_COACHES ||--o{ SEAT_LOCKS : locks

    USERS {
        int id PK
        string email UK
        string password_hash
        string full_name
    }
    TRAINS {
        string train_number PK
        string name
        string source
    }
    TRAIN_STOPS {
        int id PK
        string train_number FK
        int stop_seq
        string station_code
        string station_name
    }
    TRAIN_COACHES {
        int id PK
        string train_number FK
        string coach_code
        string coach_type
        int position
    }
    SEAT_LOCKS {
        int id PK
        int user_id FK
        string train_number
        date journey_date
        string coach_code
        int seat_number
        int from_seq
        int to_seq
        datetime expires_at
    }
    BOOKINGS {
        string pnr PK
        int user_id FK
        string train_number
        date journey_date
        string coach_code
        int from_seq
        int to_seq
        string status
    }
```

---

### 5. Smart Group Recommender & Cache-Aside Pipeline
- **Smart Group Recommender (`POST /api/bookings/recommend`):** Evaluates available seats inside the selected coach and scores candidate clusters across single bays and adjacent bay pairs. Candidates earn points for keeping the entire group in the same bay, assigning lower berths (`LB`/`SL`) to senior citizens, avoiding door/washroom-end bays (Bay 1 and the last bay), and matching side-berth preferences—returning the top 3 ranked clusters.
- **Cache-Aside Train Loader:** Looking up a train checks SQL first. On a cache miss, it optionally queries the external RailRadar API (`RAIL_API_URL` + `RAIL_API_KEY`) and persists the route/rake into SQL; if no key is configured or the external API is unreachable, it transparently serves and seeds from `backend/data/seed_trains.json` so demos never break offline.

---

## Quick Start (Local Development)

### 1. Backend (MySQL 8.0)
Ensure MySQL 8.0 is running locally and create the runtime + test databases (`CREATE DATABASE IF NOT EXISTS railview; CREATE DATABASE IF NOT EXISTS railview_test;`):
```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # set DATABASE_URL=mysql+pymysql://...
uvicorn app.main:app --reload --port 8000
```
- **Swagger UI:** `http://127.0.0.1:8000/docs`
- **Pre-seeded Demo Login:** `demo@railview.in` / `demo1234`

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
- **App URL:** `http://127.0.0.1:5173` (Vite proxies `/api/*` to `http://127.0.0.1:8000`).

### 3. Run Automated Tests (`pytest`)
```bash
PYTHONPATH=backend backend/.venv/bin/pytest -v backend/tests
```

| Test Suite | What It Verifies |
| :--- | :--- |
| `test_auth.py` | User registration, `bcrypt` login, Demo Traveler JWT, `/me`, and `403 Forbidden` on foreign PNR cancellation |
| `test_coach_templates.py` | Deterministic seat counts & bay geometry (`72` for 3A/SL, `46` for 2A, `18` for 1A, `78` for CC) + `/lookup` |
| `test_segment_overlap.py` | Overlapping conflict rejection, adjacent non-overlapping seat reuse (`1→3` + `3→6`), and instant restoration on cancel |
| `test_concurrency.py` | 20 concurrent booking threads targeting one seat — strictly `1` confirmed and `19 × 409 Conflict` |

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

## Engineering Q&A & Design Trade-offs

<details>
<summary><strong>1. Why model segment availability with interval queries instead of storing a boolean per station leg?</strong></summary>

Storing a boolean row per `(seat, leg)` explodes table size on long-distance Indian trains with 20–40 stops and turns every booking or cancellation into dozens of row updates. Storing a single `(from_seq, to_seq)` interval per booking keeps writes compact and allows exact overlap checks via `ex_from < req_to AND ex_to > req_from`. With a composite index on `(train_number, journey_date, coach_code, seat_number)`, interval checks stay fast while making cancellations an atomic single-status update.
</details>

<details>
<summary><strong>2. How does RailView guarantee zero double-bookings under high concurrency?</strong></summary>

Application-level "check-then-insert" logic fails under concurrent requests because two threads can both read "available" before either commits. RailView wraps the overlap check and booking insert inside a single ACID transaction protected by `SELECT ... FOR UPDATE` on MySQL 8.0 / PostgreSQL (and a coach-keyed `threading.RLock` when running locally on SQLite, since SQLite does not support row-level `FOR UPDATE` locks). Every competing request blocks until the winner commits, then re-evaluates the overlap query and cleanly returns `409 Conflict`.
</details>

<details>
<summary><strong>3. Why use a two-stage booking flow (5-minute hold + confirm) instead of direct booking?</strong></summary>

Selecting berths and typing passenger names/ages takes time. Without temporary holds, a user who picks 4 adjacent seats for their family would frequently hit `409 Conflict` at checkout. Storing TTL-bound rows in `seat_locks` reserves seats exclusively for the holding user for 5 minutes without permanently blocking inventory if they abandon checkout—expired locks are automatically treated as free.
</details>

<details>
<summary><strong>4. Why build a 2D-first frontend while emitting 3D-ready spatial coordinates from the backend?</strong></summary>

A 2D architectural blueprint gives instant spatial clarity—users can scan all 72 berths, washroom ends, and tier filters in a single glance without camera-navigation friction or WebGL overhead. At the same time, returning `(bay, side, tier, position_in_bay)` on every berth decouples domain geometry from presentation so a future 3D walkthrough view can consume the exact same API contract.
</details>

<details>
<summary><strong>5. Why support both SQLite and MySQL 8.0 / PostgreSQL?</strong></summary>

Local zero-config SQLite lets anyone clone the repo and run `uvicorn` and `pytest` in under 60 seconds without provisioning a local database server. Production deployments swap only `DATABASE_URL` to MySQL 8.0 or PostgreSQL, where SQLAlchemy automatically switches to native row-level `SELECT ... FOR UPDATE` transactions for multi-worker concurrency.
</details>

<details>
<summary><strong>6. How are cancellations and personal bookings protected against IDOR attacks?</strong></summary>

Every protected route extracts `user_id` strictly from the verified `HS256` JWT bearer token—never from request body parameters. On `POST /api/bookings/{pnr}/cancel`, the service verifies `booking.user_id == current_user.id` and returns `403 Forbidden` if another user attempts to cancel a guessed PNR.
</details>

<details>
<summary><strong>7. How does RailView stay reliable if an external Indian Railways API goes down or rate-limits?</strong></summary>

External railway APIs frequently throttle or change pricing. RailView treats external API calls as an optional cache-miss enrichment step inside a cache-aside pipeline (`SQL → Optional RailRadar API → backend/data/seed_trains.json`). With 14 realistic pre-seeded trains bundled locally, core search, rake inspection, and booking demos always work offline.
</details>

---

## Project Structure

```text
RailView/
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI entrypoint & CORS setup
│   │   ├── config.py                # Env settings (DATABASE_URL, JWT, optional RAIL_API)
│   │   ├── database.py              # SQLAlchemy 2.0 engine & session management
│   │   ├── models.py                # ORM models (Users, Trains, Stops, Coaches, Locks, Bookings)
│   │   ├── schemas.py               # Pydantic v2 request/response contracts
│   │   ├── routers/                 # auth.py, trains.py, coaches.py, bookings.py
│   │   └── services/                # auth_service, coach_templates, rail_api, booking_service, recommender
│   ├── data/seed_trains.json        # 14 pre-seeded iconic Indian trains
│   ├── tests/                       # pytest suite (auth, templates, segment overlap, concurrency)
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/client.ts            # Typed REST client + JWT interceptor
│   │   ├── store/useTrainStore.ts   # Zustand global state
│   │   ├── components/              # RakeStrip, Coach2DMap, BayCard2D, SeatInspectorCard,
│   │   │                            # BookingSidebar, SmartFilterPanel, RaceSimulatorPanel, etc.
│   │   └── types/train.ts
│   └── package.json
├── vercel.json                      # Full-stack Vercel routing config
└── render.yaml                      # Render backend deployment config
```

---

## Deployment

### Environment Variables

| Variable | Required | Description |
| :--- | :---: | :--- |
| `DATABASE_URL` | Prod / Local | SQLAlchemy connection string (defaults to local MySQL 8.0 `mysql+pymysql://root@127.0.0.1:3306/railview`; supports `postgresql://...`) |
| `JWT_SECRET_KEY` | Yes | Strong random secret used to sign `HS256` tokens |
| `RAIL_API_URL` | Optional | Live railway API base URL (e.g., `https://api.railradar.in`) |
| `RAIL_API_KEY` | Optional | API key for external train lookups outside the 14 seeded trains |
| `VITE_API_BASE_URL` | Split Deploy | Backend base URL when deploying `frontend/` separately from `backend/` |

### Deployment Options
- **Vercel Services (Full-Stack Monorepo):** Root [`vercel.json`](vercel.json) routes `/api/(.*)` to `backend/app.main:app` and `/(.*)` to the Vite `frontend/` build. Set `JWT_SECRET_KEY`, `DATABASE_URL` (MySQL 8.0 or Postgres such as Neon), and optionally `RAIL_API_URL` + `RAIL_API_KEY`.
- **Render (Backend) + Vercel (Frontend):** Use [`render.yaml`](render.yaml) for the FastAPI service and set `VITE_API_BASE_URL` on the Vercel frontend project.
