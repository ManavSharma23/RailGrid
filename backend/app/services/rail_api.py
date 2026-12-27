"""Cache-aside train lookup, external railway API adapter, and local seed loader."""

from functools import lru_cache
import json
from pathlib import Path
import re
from typing import Any, Optional

import httpx
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.config import BACKEND_DIR, get_settings
from app.models import Train, TrainCoach, TrainStop

SEED_FILE = BACKEND_DIR / "data" / "seed_trains.json"

COACH_SEAT_COUNTS: dict[str, int] = {
    "1A": 18,
    "2A": 46,
    "3A": 72,
    "SL": 72,
    "CC": 78,
}

NON_BOOKABLE_TYPES = {"LOCO", "EOG", "PC", "SLR", "GEN", "DL"}


def normalize_coach_code(raw_code: str) -> tuple[str, str, Optional[str], bool, int]:
    """
    Normalize a raw Indian Railways coach label into:
    (coach_code, coach_type, display_badge, is_bookable, total_seats).
    """
    code = raw_code.strip().upper()

    if code in {"LOCO", "ENGINE", "ENG"}:
        return "LOCO" if code in {"ENGINE", "ENG"} else code, "LOCO", None, False, 0
    if code.startswith(("EOG", "LPR")) or code.startswith(("SLR", "VP")) or code.startswith("DL"):
        if code.startswith(("EOG", "LPR")):
            ctype = "EOG"
        elif code.startswith(("SLR", "VP")):
            ctype = "SLR"
        else:
            ctype = "DL"
        return code, ctype, None, False, 0
    if code == "PC":
        return code, "PC", None, False, 0
    if code.startswith("GEN") or code in {"UR", "GS"}:
        return code, "GEN", None, False, 0

    if re.match(r"^H\d+$", code):
        return code, "1A", None, True, COACH_SEAT_COUNTS["1A"]
    if re.match(r"^(AE|A)\d+$", code):
        return code, "2A", None, True, COACH_SEAT_COUNTS["2A"]
    if re.match(r"^(BE|B)\d+$", code):
        return code, "3A", None, True, COACH_SEAT_COUNTS["3A"]
    if re.match(r"^M\d+$", code):
        return code, "3A", "3E", True, COACH_SEAT_COUNTS["3A"]
    if re.match(r"^(SE|S)\d+$", code):
        return code, "SL", None, True, COACH_SEAT_COUNTS["SL"]
    if re.match(r"^[CE]\d+$", code):
        badge = "EC" if code.startswith("E") else None
        return code, "CC", badge, True, COACH_SEAT_COUNTS["CC"]

    # Unknown prefix graceful fallback -> non-bookable utility car
    return code, "GEN", None, False, 0


@lru_cache(maxsize=1)
def load_seed_trains() -> list[dict[str, Any]]:
    """Read and cache the offline verified Indian trains JSON."""
    if not SEED_FILE.exists():
        return []
    with SEED_FILE.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def _persist_train_payload(db: Session, payload: dict[str, Any], data_source: str) -> Train:
    """Persist a normalized train payload (train + stops + coaches) into SQL."""
    train_number = str(payload["train_number"]).strip()
    existing = db.scalar(
        select(Train)
        .options(selectinload(Train.stops), selectinload(Train.coaches))
        .where(Train.train_number == train_number)
    )
    if existing is not None:
        return existing

    train = Train(
        train_number=train_number,
        train_name=payload["train_name"].strip(),
        source_code=payload["source_code"].strip().upper(),
        dest_code=payload["dest_code"].strip().upper(),
        data_source=data_source,
    )
    db.add(train)
    db.flush()

    for stop in payload["stops"]:
        db.add(
            TrainStop(
                train_id=train.id,
                stop_order=int(stop["stop_order"]),
                station_code=stop["station_code"].strip().upper(),
                station_name=stop["station_name"].strip(),
                arrival_time=stop.get("arrival_time"),
                departure_time=stop.get("departure_time"),
                distance_km=int(stop.get("distance_km", 0)),
            )
        )

    # Deduplicate coach_code while preserving order
    seen_codes: set[str] = set()
    eog_counter = 0
    gen_counter = 0
    slr_counter = 0
    for idx, raw_coach in enumerate(payload["coaches"], start=1):
        code, coach_type, badge, is_bookable, total_seats = normalize_coach_code(raw_coach)
        unique_code = code
        if unique_code in seen_codes:
            if coach_type == "EOG":
                eog_counter += 1
                unique_code = f"EOG{eog_counter + 1}"
            elif coach_type == "GEN":
                gen_counter += 1
                unique_code = f"GEN{gen_counter + 1}"
            elif coach_type == "SLR":
                slr_counter += 1
                unique_code = f"SLR{slr_counter + 1}"
            else:
                unique_code = f"{code}_{idx}"
        seen_codes.add(unique_code)

        db.add(
            TrainCoach(
                train_id=train.id,
                position=idx,
                coach_code=unique_code,
                coach_type=coach_type,
                display_badge=badge,
                is_bookable=is_bookable,
                total_seats=total_seats,
            )
        )

    db.commit()
    return db.scalar(
        select(Train)
        .options(selectinload(Train.stops), selectinload(Train.coaches))
        .where(Train.id == train.id)
    )  # type: ignore[return-value]


def seed_all_trains(db: Session) -> int:
    """Populate the database with all trains from seed_trains.json if not yet present."""
    inserted = 0
    existing_numbers = set(db.scalars(select(Train.train_number)).all())
    for item in load_seed_trains():
        if str(item["train_number"]).strip() not in existing_numbers:
            try:
                _persist_train_payload(db, item, data_source="SEED")
                inserted += 1
            except IntegrityError:
                # Safe when multiple workers run startup lifespan concurrently
                db.rollback()
    return inserted


def normalize_railradar_payload(
    train_number: str,
    schedule_json: dict[str, Any],
    coaches_json: Optional[dict[str, Any]] = None,
) -> Optional[dict[str, Any]]:
    """Convert RailRadar /v1/trains/{number} + /coaches payloads into internal train schema."""
    data = schedule_json.get("data") if isinstance(schedule_json, dict) else None
    if not isinstance(data, dict):
        return None
    train_meta = data.get("train")
    route = data.get("route")
    if not isinstance(train_meta, dict) or not isinstance(route, list) or not route:
        return None

    stops: list[dict[str, Any]] = []
    for idx, stop in enumerate(route, start=1):
        station = stop.get("station") or {}
        code = str(station.get("code") or "").strip().upper()
        if not code:
            continue
        stops.append(
            {
                "stop_order": idx,
                "station_code": code,
                "station_name": str(station.get("name") or code).strip(),
                "arrival_time": stop.get("arrival"),
                "departure_time": stop.get("departure"),
                "distance_km": int(round(float(stop.get("distance") or 0))),
            }
        )
    if len(stops) < 2:
        return None

    coach_codes: list[str] = []
    coach_data = coaches_json.get("data") if isinstance(coaches_json, dict) else None
    if isinstance(coach_data, dict) and isinstance(coach_data.get("rake"), list):
        coach_codes = [str(c.get("code") or "").strip() for c in coach_data["rake"] if c.get("code")]
    elif isinstance(train_meta.get("coachPosition"), str):
        coach_codes = [c.strip() for c in train_meta["coachPosition"].split("-") if c.strip()]

    if not coach_codes:
        return None

    src_code = str((train_meta.get("source") or {}).get("code") or stops[0]["station_code"]).upper()
    dst_code = str((train_meta.get("destination") or {}).get("code") or stops[-1]["station_code"]).upper()

    return {
        "train_number": str(train_meta.get("number") or train_number).strip(),
        "train_name": str(train_meta.get("name") or f"Train {train_number}").strip(),
        "source_code": src_code,
        "dest_code": dst_code,
        "stops": stops,
        "coaches": coach_codes,
    }


async def _fetch_from_external_api(train_number: str) -> Optional[dict[str, Any]]:
    """
    External Railway API adapter (supports RailRadar /v1/trains/{number} + /coaches).
    Returns normalized payload if RAIL_API_URL & RAIL_API_KEY are set and return valid data,
    otherwise returns None so the caller falls back cleanly to seed_trains.json.
    """
    settings = get_settings()
    if not settings.RAIL_API_URL or not settings.RAIL_API_KEY:
        return None

    base = settings.RAIL_API_URL.rstrip("/")
    headers: dict[str, str] = {"Authorization": f"Bearer {settings.RAIL_API_KEY}"}
    if settings.RAIL_API_HOST:
        headers["x-rapidapi-key"] = settings.RAIL_API_KEY
        headers["x-rapidapi-host"] = settings.RAIL_API_HOST

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            if "railradar.in" in base:
                sched_resp = await client.get(
                    f"{base}/v1/trains/{train_number}",
                    params={"haltsOnly": "true"},
                    headers=headers,
                )
                if sched_resp.status_code != 200:
                    return None
                coaches_resp = await client.get(
                    f"{base}/v1/trains/{train_number}/coaches",
                    headers=headers,
                )
                coaches_json = coaches_resp.json() if coaches_resp.status_code == 200 else None
                return normalize_railradar_payload(train_number, sched_resp.json(), coaches_json)

            resp = await client.get(f"{base}/trains/{train_number}", headers=headers)
            if resp.status_code != 200:
                return None
            data = resp.json()
            if not isinstance(data, dict) or "stops" not in data or "coaches" not in data:
                return None
            return data
    except (httpx.HTTPError, ValueError):
        return None


def search_trains(db: Session, query: str, limit: int = 12) -> list[Train]:
    """Search cached trains by number or name (< 50ms)."""
    q = query.strip()
    stmt = select(Train).order_by(Train.train_number).limit(limit)
    if q:
        pattern = f"%{q}%"
        stmt = (
            select(Train)
            .where(
                or_(
                    Train.train_number.ilike(pattern),
                    Train.train_name.ilike(pattern),
                    Train.source_code.ilike(pattern),
                    Train.dest_code.ilike(pattern),
                )
            )
            .order_by(Train.train_number)
            .limit(limit)
        )
    return list(db.scalars(stmt).all())


async def resolve_train(db: Session, train_number: str) -> Optional[Train]:
    """
    Cache-aside pipeline:
    1. Check SQL `trains` table.
    2. On cache miss, try external Railway API if configured.
    3. Fall back to `seed_trains.json`.
    """
    normalized = train_number.strip()
    cached = db.scalar(
        select(Train)
        .options(selectinload(Train.stops), selectinload(Train.coaches))
        .where(Train.train_number == normalized)
    )
    if cached is not None:
        return cached

    api_payload = await _fetch_from_external_api(normalized)
    if api_payload is not None:
        return _persist_train_payload(db, api_payload, data_source="API")

    for item in load_seed_trains():
        if str(item["train_number"]).strip() == normalized:
            return _persist_train_payload(db, item, data_source="SEED")

    return None
