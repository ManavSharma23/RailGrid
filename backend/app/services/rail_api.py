"""Cache-aside train lookup, external railway API adapter, and local seed loader."""

from functools import lru_cache
import json
from pathlib import Path
import re
from typing import Any, Optional

import httpx
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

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

    if code in {"LOCO", "ENGINE"}:
        return code, "LOCO", None, False, 0
    if code.startswith("EOG") or code.startswith("SLR") or code.startswith("DL"):
        ctype = "EOG" if code.startswith("EOG") else ("SLR" if code.startswith("SLR") else "DL")
        return code, ctype, None, False, 0
    if code == "PC":
        return code, "PC", None, False, 0
    if code.startswith("GEN") or code in {"UR", "GS"}:
        return code, "GEN", None, False, 0

    if re.match(r"^H\d+$", code):
        return code, "1A", None, True, COACH_SEAT_COUNTS["1A"]
    if re.match(r"^A\d+$", code):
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
        .options(joinedload(Train.stops), joinedload(Train.coaches))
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
        .options(joinedload(Train.stops), joinedload(Train.coaches))
        .where(Train.id == train.id)
    )  # type: ignore[return-value]


def seed_all_trains(db: Session) -> int:
    """Populate the database with all trains from seed_trains.json if not yet present."""
    inserted = 0
    existing_numbers = set(db.scalars(select(Train.train_number)).all())
    for item in load_seed_trains():
        if str(item["train_number"]).strip() not in existing_numbers:
            _persist_train_payload(db, item, data_source="SEED")
            inserted += 1
    return inserted


async def _fetch_from_external_api(train_number: str) -> Optional[dict[str, Any]]:
    """
    Optional external Railway API adapter.
    Returns normalized payload if RAIL_API_URL & RAIL_API_KEY are set and return valid data,
    otherwise returns None so the caller falls back cleanly to seed_trains.json.
    """
    settings = get_settings()
    if not settings.RAIL_API_URL or not settings.RAIL_API_KEY:
        return None

    headers = {"x-rapidapi-key": settings.RAIL_API_KEY}
    if settings.RAIL_API_HOST:
        headers["x-rapidapi-host"] = settings.RAIL_API_HOST

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                f"{settings.RAIL_API_URL.rstrip('/')}/trains/{train_number}",
                headers=headers,
            )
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
        .options(joinedload(Train.stops), joinedload(Train.coaches))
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
