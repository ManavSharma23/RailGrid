"""Transactional booking engine: segment overlap, temporary holds, FOR UPDATE locking, cancel & race simulator."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
import secrets
import threading
import time
from typing import Callable, Optional

from fastapi import HTTPException, status
from sqlalchemy import and_, delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import SessionLocal, coach_critical_section
from app.models import Booking, SeatLock, Train, TrainCoach, TrainStop, User, utcnow
from app.schemas import (
    BookedSeatDetail,
    BookingReceiptOut,
    CoachLayoutOut,
    ConfirmBookingRequest,
    HoldRequest,
    HoldResponse,
    OccupiedSegment,
    ReleaseHoldRequest,
    SeatItem,
    SeatStatus,
    SimulateRaceRequest,
    SimulateRaceResponse,
)
from app.services.auth_service import ensure_system_seed_user
from app.services.coach_templates import generate_coach_template


def _begin_fresh_locking_transaction(db: Session) -> None:
    """
    Close any implicit read-only transaction before acquiring InnoDB FOR UPDATE locks.
    Prevents a prior SELECT (such as auth dependency or User fetch) from pinning an
    earlier MySQL REPEATABLE READ snapshot prior to row-level locking.
    """
    if db.in_transaction():
        db.commit()


def _resolve_train_and_coach(
    db: Session,
    train_number: str,
    coach_code: str,
    from_stop_order: int,
    to_stop_order: int,
    lock_coach_row: bool = False,
) -> tuple[Train, TrainCoach, dict[int, TrainStop]]:
    """Validate train, stops, and bookable coach; optionally lock the TrainCoach row on MySQL."""
    if from_stop_order >= to_stop_order:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="from_stop_order must be strictly less than to_stop_order",
        )

    train = db.scalar(
        select(Train)
        .options(joinedload(Train.stops))
        .where(Train.train_number == train_number.strip())
    )
    if train is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Train {train_number} not found",
        )

    stops_by_order = {s.stop_order: s for s in train.stops}
    if from_stop_order not in stops_by_order or to_stop_order not in stops_by_order:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid from_stop_order or to_stop_order for this train",
        )

    coach_stmt = select(TrainCoach).where(
        TrainCoach.train_id == train.id,
        TrainCoach.coach_code == coach_code.strip().upper(),
    )
    if lock_coach_row and db.bind is not None and db.bind.dialect.name != "sqlite":
        coach_stmt = coach_stmt.with_for_update()

    coach = db.scalar(coach_stmt)
    if coach is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Coach {coach_code} not found on train {train_number}",
        )
    if not coach.is_bookable:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Coach {coach.coach_code} ({coach.coach_type}) is not bookable",
        )

    return train, coach, stops_by_order


def _validate_seat_numbers(coach: TrainCoach, seat_numbers: list[int]) -> None:
    for seat_num in seat_numbers:
        if seat_num < 1 or seat_num > coach.total_seats:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Seat {seat_num} is out of range (1..{coach.total_seats}) for coach {coach.coach_code}",
            )


def lazy_cleanup_expired_locks(
    db: Session,
    now: Optional[datetime] = None,
    train_id: Optional[int] = None,
    journey_date: Optional[date] = None,
    coach_code: Optional[str] = None,
) -> None:
    """Purge expired seat locks atomically; scope to coach/date during writes to avoid gap contention."""
    cutoff = now or utcnow()
    conditions = [SeatLock.expires_at <= cutoff]
    if train_id is not None:
        conditions.append(SeatLock.train_id == train_id)
    if journey_date is not None:
        conditions.append(SeatLock.journey_date == journey_date)
    if coach_code is not None:
        conditions.append(SeatLock.coach_code == coach_code)
    db.execute(delete(SeatLock).where(and_(*conditions)))


def get_overlapping_seat_maps(
    db: Session,
    train_id: int,
    journey_date: date,
    coach_code: str,
    from_stop_order: int,
    to_stop_order: int,
    for_update: bool = False,
) -> tuple[set[int], dict[int, SeatLock]]:
    """
    Two single-shot queries for segment availability:
    Overlap condition: ex_from < req_to AND ex_to > req_from.
    """
    now = utcnow()
    use_for_update = (
        for_update and db.bind is not None and db.bind.dialect.name != "sqlite"
    )

    booking_stmt = select(Booking.seat_number).where(
        and_(
            Booking.train_id == train_id,
            Booking.journey_date == journey_date,
            Booking.coach_code == coach_code,
            Booking.status == "CONFIRMED",
            Booking.from_stop_order < to_stop_order,
            Booking.to_stop_order > from_stop_order,
        )
    )
    if use_for_update:
        booking_stmt = booking_stmt.with_for_update()

    booked_seats = set(db.scalars(booking_stmt).all())

    lock_stmt = select(SeatLock).where(
        and_(
            SeatLock.train_id == train_id,
            SeatLock.journey_date == journey_date,
            SeatLock.coach_code == coach_code,
            SeatLock.expires_at > now,
            SeatLock.from_stop_order < to_stop_order,
            SeatLock.to_stop_order > from_stop_order,
        )
    )
    if use_for_update:
        lock_stmt = lock_stmt.with_for_update()

    active_locks = db.scalars(lock_stmt).all()

    lock_by_seat: dict[int, SeatLock] = {}
    for lock in active_locks:
        lock_by_seat[lock.seat_number] = lock

    return booked_seats, lock_by_seat


def get_coach_availability_counts(
    db: Session,
    train_id: int,
    journey_date: date,
    from_stop_order: int,
    to_stop_order: int,
) -> dict[str, int]:
    """Compute unavailable (booked + held) seat counts per coach for the Rake Strip."""
    now = utcnow()
    booked_rows = db.execute(
        select(Booking.coach_code, Booking.seat_number)
        .where(
            and_(
                Booking.train_id == train_id,
                Booking.journey_date == journey_date,
                Booking.status == "CONFIRMED",
                Booking.from_stop_order < to_stop_order,
                Booking.to_stop_order > from_stop_order,
            )
        )
        .distinct()
    ).all()

    held_rows = db.execute(
        select(SeatLock.coach_code, SeatLock.seat_number)
        .where(
            and_(
                SeatLock.train_id == train_id,
                SeatLock.journey_date == journey_date,
                SeatLock.expires_at > now,
                SeatLock.from_stop_order < to_stop_order,
                SeatLock.to_stop_order > from_stop_order,
            )
        )
        .distinct()
    ).all()

    unavailable_by_coach: dict[str, set[int]] = {}
    for coach_code, seat_num in [*booked_rows, *held_rows]:
        unavailable_by_coach.setdefault(coach_code, set()).add(seat_num)

    return {coach_code: len(seats) for coach_code, seats in unavailable_by_coach.items()}


def build_coach_layout(
    db: Session,
    train_number: str,
    coach_code: str,
    journey_date: date,
    from_stop_order: int,
    to_stop_order: int,
    current_user_id: Optional[int] = None,
) -> CoachLayoutOut:
    """Return 3D-ready seat templates enriched with live segment availability and full-route occupied segments."""
    train, coach, stops_by_order = _resolve_train_and_coach(
        db, train_number, coach_code, from_stop_order, to_stop_order
    )
    now = utcnow()
    lazy_cleanup_expired_locks(
        db,
        now=now,
        train_id=train.id,
        journey_date=journey_date,
        coach_code=coach.coach_code,
    )
    db.commit()

    total_bays, templates = generate_coach_template(coach.coach_type)
    booked_seats, lock_by_seat = get_overlapping_seat_maps(
        db, train.id, journey_date, coach.coach_code, from_stop_order, to_stop_order
    )

    # Full-route occupancy for the seat on journey_date (independent of active segment filter)
    all_confirmed = db.scalars(
        select(Booking)
        .where(
            and_(
                Booking.train_id == train.id,
                Booking.journey_date == journey_date,
                Booking.coach_code == coach.coach_code,
                Booking.status == "CONFIRMED",
            )
        )
        .order_by(Booking.seat_number, Booking.from_stop_order, Booking.to_stop_order)
    ).all()

    all_active_locks = db.scalars(
        select(SeatLock)
        .where(
            and_(
                SeatLock.train_id == train.id,
                SeatLock.journey_date == journey_date,
                SeatLock.coach_code == coach.coach_code,
                SeatLock.expires_at > now,
            )
        )
        .order_by(SeatLock.seat_number, SeatLock.from_stop_order, SeatLock.to_stop_order)
    ).all()

    occupied_by_seat: dict[int, list[OccupiedSegment]] = {}
    for row in all_confirmed:
        from_stop = stops_by_order.get(row.from_stop_order)
        to_stop = stops_by_order.get(row.to_stop_order)
        occupied_by_seat.setdefault(row.seat_number, []).append(
            OccupiedSegment(
                from_seq=row.from_stop_order,
                to_seq=row.to_stop_order,
                from_code=from_stop.station_code if from_stop else f"S{row.from_stop_order}",
                to_code=to_stop.station_code if to_stop else f"S{row.to_stop_order}",
                kind="BOOKED",
            )
        )
    for lock in all_active_locks:
        from_stop = stops_by_order.get(lock.from_stop_order)
        to_stop = stops_by_order.get(lock.to_stop_order)
        kind = (
            "YOUR_HOLD"
            if current_user_id is not None and lock.user_id == current_user_id
            else "HELD"
        )
        occupied_by_seat.setdefault(lock.seat_number, []).append(
            OccupiedSegment(
                from_seq=lock.from_stop_order,
                to_seq=lock.to_stop_order,
                from_code=from_stop.station_code if from_stop else f"S{lock.from_stop_order}",
                to_code=to_stop.station_code if to_stop else f"S{lock.to_stop_order}",
                kind=kind,
            )
        )

    items: list[SeatItem] = []
    available_count = 0
    held_count = 0
    booked_count = 0
    selected_count = 0

    for tpl in templates:
        hold_exp: Optional[datetime] = None
        if tpl.seat_number in booked_seats:
            seat_status: SeatStatus = "BOOKED"
            booked_count += 1
        elif tpl.seat_number in lock_by_seat:
            lock = lock_by_seat[tpl.seat_number]
            hold_exp = lock.expires_at
            if current_user_id is not None and lock.user_id == current_user_id:
                seat_status = "SELECTED"
                selected_count += 1
            else:
                seat_status = "HELD"
                held_count += 1
        else:
            seat_status = "AVAILABLE"
            available_count += 1

        segments = sorted(
            occupied_by_seat.get(tpl.seat_number, []),
            key=lambda s: (s.from_seq, s.to_seq),
        )
        items.append(
            SeatItem(
                **tpl.model_dump(),
                status=seat_status,
                hold_expires_at=hold_exp,
                occupied_segments=segments,
            )
        )

    return CoachLayoutOut(
        train_number=train.train_number,
        train_name=train.train_name,
        journey_date=journey_date,
        from_stop_order=from_stop_order,
        to_stop_order=to_stop_order,
        coach_code=coach.coach_code,
        coach_type=coach.coach_type,
        display_badge=coach.display_badge,
        total_seats=coach.total_seats,
        available_count=available_count,
        held_count=held_count,
        booked_count=booked_count,
        selected_count=selected_count,
        total_bays=total_bays,
        seats=items,
    )


def hold_seats(db: Session, req: HoldRequest, current_user: User) -> HoldResponse:
    """Acquire a 5-minute temporary lock on requested seats for current_user."""
    settings = get_settings()
    coach_code = req.coach_code.strip().upper()
    unique_seats = sorted(set(req.seat_numbers))

    _begin_fresh_locking_transaction(db)
    train, coach, _ = _resolve_train_and_coach(
        db, req.train_number, coach_code, req.from_stop_order, req.to_stop_order
    )
    _validate_seat_numbers(coach, unique_seats)
    db.commit()

    with coach_critical_section(db, train.id, req.journey_date, coach.coach_code):
        _resolve_train_and_coach(
            db, req.train_number, coach_code, req.from_stop_order, req.to_stop_order, lock_coach_row=True
        )
        now = utcnow()
        lazy_cleanup_expired_locks(
            db,
            now=now,
            train_id=train.id,
            journey_date=req.journey_date,
            coach_code=coach.coach_code,
        )

        # Enforce max held seats per user
        existing_user_locks = db.scalars(
            select(SeatLock).where(
                SeatLock.user_id == current_user.id,
                SeatLock.expires_at > now,
            )
        ).all()
        existing_user_seat_keys = {
            (l.train_id, l.journey_date, l.coach_code, l.seat_number) for l in existing_user_locks
        }
        new_seat_keys = {
            (train.id, req.journey_date, coach.coach_code, s) for s in unique_seats
        }
        if len(existing_user_seat_keys | new_seat_keys) > settings.MAX_HELD_SEATS_PER_USER:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"You can hold at most {settings.MAX_HELD_SEATS_PER_USER} seats at once",
            )

        booked_seats, lock_by_seat = get_overlapping_seat_maps(
            db,
            train.id,
            req.journey_date,
            coach.coach_code,
            req.from_stop_order,
            req.to_stop_order,
            for_update=True,
        )

        for seat_num in unique_seats:
            if seat_num in booked_seats:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Seat {seat_num} is already booked on an overlapping segment",
                )
            existing_lock = lock_by_seat.get(seat_num)
            if existing_lock is not None and existing_lock.user_id != current_user.id:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Seat {seat_num} is temporarily held by another passenger",
                )

        expires_at = now + timedelta(seconds=settings.HOLD_TTL_SECONDS)
        # Replace user's existing locks on these exact seats/journey with refreshed TTL
        db.execute(
            delete(SeatLock).where(
                and_(
                    SeatLock.user_id == current_user.id,
                    SeatLock.train_id == train.id,
                    SeatLock.journey_date == req.journey_date,
                    SeatLock.coach_code == coach.coach_code,
                    SeatLock.seat_number.in_(unique_seats),
                )
            )
        )
        for seat_num in unique_seats:
            db.add(
                SeatLock(
                    user_id=current_user.id,
                    train_id=train.id,
                    journey_date=req.journey_date,
                    coach_code=coach.coach_code,
                    seat_number=seat_num,
                    from_stop_order=req.from_stop_order,
                    to_stop_order=req.to_stop_order,
                    expires_at=expires_at,
                )
            )
        db.commit()

    return HoldResponse(coach_code=coach.coach_code, held_seats=unique_seats, expires_at=expires_at)


def release_holds(db: Session, req: ReleaseHoldRequest, current_user: User) -> dict[str, int]:
    """Release seat holds owned by current_user."""
    coach_code = req.coach_code.strip().upper()
    train, coach, _ = _resolve_train_and_coach(
        db, req.train_number, coach_code, req.from_stop_order, req.to_stop_order
    )
    with coach_critical_section(db, train.id, req.journey_date, coach.coach_code):
        res = db.execute(
            delete(SeatLock).where(
                and_(
                    SeatLock.user_id == current_user.id,
                    SeatLock.train_id == train.id,
                    SeatLock.journey_date == req.journey_date,
                    SeatLock.coach_code == coach.coach_code,
                    SeatLock.seat_number.in_(req.seat_numbers),
                )
            )
        )
        db.commit()
    return {"released": res.rowcount or 0}


def _generate_unique_pnr(db: Session) -> str:
    """Generate a unique 10-digit Indian Railways style numeric PNR."""
    for _ in range(10):
        first_digit = secrets.choice("123456789")
        rest = "".join(secrets.choice("0123456789") for _ in range(9))
        candidate = first_digit + rest
        exists = db.scalar(select(Booking.id).where(Booking.pnr == candidate).limit(1))
        if exists is None:
            return candidate
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Failed to generate unique PNR",
    )


def _format_receipt(
    train: Train,
    coach_type: str,
    stops_by_order: dict[int, TrainStop],
    rows: list[Booking],
) -> BookingReceiptOut:
    first = rows[0]
    _, templates = generate_coach_template(coach_type)
    berth_by_seat = {t.seat_number: t.berth_type for t in templates}
    from_stop = stops_by_order[first.from_stop_order]
    to_stop = stops_by_order[first.to_stop_order]

    return BookingReceiptOut(
        pnr=first.pnr,
        status=first.status,
        train_number=train.train_number,
        train_name=train.train_name,
        journey_date=first.journey_date,
        coach_code=first.coach_code,
        from_stop_order=first.from_stop_order,
        from_station_code=from_stop.station_code,
        from_station_name=from_stop.station_name,
        to_stop_order=first.to_stop_order,
        to_station_code=to_stop.station_code,
        to_station_name=to_stop.station_name,
        created_at=first.created_at,
        passengers=[
            BookedSeatDetail(
                seat_number=r.seat_number,
                passenger_name=r.passenger_name,
                passenger_age=r.passenger_age,
                berth_type=berth_by_seat.get(r.seat_number, "SEAT"),
            )
            for r in sorted(rows, key=lambda x: x.seat_number)
        ],
    )


def confirm_booking(
    db: Session, req: ConfirmBookingRequest, current_user: User
) -> BookingReceiptOut:
    """
    ACID two-stage confirmation with coach-level serialization (FOR UPDATE on MySQL / RLock on SQLite).
    Raises 409 Conflict if any seat overlaps a CONFIRMED booking or a foreign active hold.
    """
    coach_code = req.coach_code.strip().upper()
    seat_numbers = [p.seat_number for p in req.passengers]

    _begin_fresh_locking_transaction(db)
    train, coach, stops_by_order = _resolve_train_and_coach(
        db, req.train_number, coach_code, req.from_stop_order, req.to_stop_order
    )
    _validate_seat_numbers(coach, seat_numbers)
    db.commit()

    with coach_critical_section(db, train.id, req.journey_date, coach.coach_code):
        _resolve_train_and_coach(
            db, req.train_number, coach_code, req.from_stop_order, req.to_stop_order, lock_coach_row=True
        )
        now = utcnow()
        lazy_cleanup_expired_locks(
            db,
            now=now,
            train_id=train.id,
            journey_date=req.journey_date,
            coach_code=coach.coach_code,
        )

        booked_seats, lock_by_seat = get_overlapping_seat_maps(
            db,
            train.id,
            req.journey_date,
            coach.coach_code,
            req.from_stop_order,
            req.to_stop_order,
            for_update=True,
        )

        for seat_num in seat_numbers:
            if seat_num in booked_seats:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Seat {seat_num} is already booked on an overlapping segment",
                )
            existing_lock = lock_by_seat.get(seat_num)
            if existing_lock is not None and existing_lock.user_id != current_user.id:
                db.rollback()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Seat {seat_num} is held by another user",
                )

        pnr = _generate_unique_pnr(db)
        created_rows: list[Booking] = []
        for passenger in req.passengers:
            booking = Booking(
                pnr=pnr,
                user_id=current_user.id,
                train_id=train.id,
                journey_date=req.journey_date,
                coach_code=coach.coach_code,
                seat_number=passenger.seat_number,
                from_stop_order=req.from_stop_order,
                to_stop_order=req.to_stop_order,
                passenger_name=passenger.passenger_name.strip(),
                passenger_age=passenger.passenger_age,
                status="CONFIRMED",
                created_at=now,
            )
            db.add(booking)
            created_rows.append(booking)

        # Clear user's locks for the confirmed seats
        db.execute(
            delete(SeatLock).where(
                and_(
                    SeatLock.user_id == current_user.id,
                    SeatLock.train_id == train.id,
                    SeatLock.journey_date == req.journey_date,
                    SeatLock.coach_code == coach.coach_code,
                    SeatLock.seat_number.in_(seat_numbers),
                )
            )
        )
        db.commit()

    return _format_receipt(train, coach.coach_type, stops_by_order, created_rows)


def get_user_bookings(db: Session, current_user: User) -> list[BookingReceiptOut]:
    """Return all bookings owned by current_user grouped by PNR (newest first)."""
    rows = db.scalars(
        select(Booking)
        .options(
            joinedload(Booking.train).joinedload(Train.stops),
            joinedload(Booking.train).joinedload(Train.coaches),
        )
        .where(Booking.user_id == current_user.id)
        .order_by(Booking.created_at.desc(), Booking.id.desc())
    ).unique().all()

    grouped: dict[str, list[Booking]] = {}
    for row in rows:
        grouped.setdefault(row.pnr, []).append(row)

    receipts: list[BookingReceiptOut] = []
    for pnr_rows in grouped.values():
        train = pnr_rows[0].train
        stops_by_order = {s.stop_order: s for s in train.stops}
        coach_map = {c.coach_code: c.coach_type for c in train.coaches}
        coach_type = coach_map.get(pnr_rows[0].coach_code, "3A")
        receipts.append(_format_receipt(train, coach_type, stops_by_order, pnr_rows))

    return receipts


def cancel_booking(db: Session, pnr: str, current_user: User) -> BookingReceiptOut:
    """Cancel a CONFIRMED PNR owned by current_user; raise 403 if owned by someone else."""
    _begin_fresh_locking_transaction(db)
    use_for_update = db.bind is not None and db.bind.dialect.name != "sqlite"

    stmt = select(Booking).where(Booking.pnr == pnr.strip())
    if use_for_update:
        stmt = stmt.with_for_update()

    locked_rows = db.scalars(stmt).all()
    if not locked_rows:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Booking with PNR {pnr} not found",
        )

    if any(r.user_id != current_user.id for r in locked_rows):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to cancel this booking",
        )

    if all(r.status == "CANCELLED" for r in locked_rows):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This booking is already cancelled",
        )

    train_id = locked_rows[0].train_id
    journey_date_val = locked_rows[0].journey_date
    coach_code = locked_rows[0].coach_code

    with coach_critical_section(db, train_id, journey_date_val, coach_code):
        for r in locked_rows:
            r.status = "CANCELLED"
        db.commit()

    train = db.scalar(
        select(Train)
        .options(joinedload(Train.stops), joinedload(Train.coaches))
        .where(Train.id == train_id)
    )
    assert train is not None
    stops_by_order = {s.stop_order: s for s in train.stops}
    coach_map = {c.coach_code: c.coach_type for c in train.coaches}
    coach_type = coach_map.get(coach_code, "3A")
    return _format_receipt(train, coach_type, stops_by_order, list(locked_rows))


def simulate_race(
    req: SimulateRaceRequest,
    current_user_id: int,
    session_factory: Optional[Callable[[], Session]] = None,
) -> SimulateRaceResponse:
    """
    Spawn N synchronized threads hitting confirm_booking() on the exact same seat
    and segment via a threading.Barrier to prove zero double-bookings under load.
    """
    factory = session_factory or SessionLocal
    # Pre-flight validation using one short-lived session
    with factory() as db:
        _, coach, _ = _resolve_train_and_coach(
            db, req.train_number, req.coach_code, req.from_stop_order, req.to_stop_order
        )
        _validate_seat_numbers(coach, [req.seat_number])

    barrier = threading.Barrier(req.concurrency)
    results_lock = threading.Lock()
    outcomes: list[tuple[int, Optional[str]]] = []

    def worker(worker_idx: int) -> None:
        barrier.wait(timeout=10)
        confirm_req = ConfirmBookingRequest(
            train_number=req.train_number,
            journey_date=req.journey_date,
            coach_code=req.coach_code,
            from_stop_order=req.from_stop_order,
            to_stop_order=req.to_stop_order,
            passengers=[
                {
                    "seat_number": req.seat_number,
                    "passenger_name": f"Race Thread {worker_idx + 1}",
                    "passenger_age": 30,
                }
            ],
        )
        with factory() as thread_db:
            user = thread_db.get(User, current_user_id)
            if user is None:
                with results_lock:
                    outcomes.append((401, None))
                return
            try:
                receipt = confirm_booking(thread_db, confirm_req, user)
                with results_lock:
                    outcomes.append((201, receipt.pnr))
            except HTTPException as exc:
                with results_lock:
                    outcomes.append((exc.status_code, None))
            except Exception:
                with results_lock:
                    outcomes.append((500, None))

    start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=req.concurrency) as executor:
        futures = [executor.submit(worker, idx) for idx in range(req.concurrency)]
        for fut in futures:
            fut.result()
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)

    confirmed = sum(1 for code, _ in outcomes if code == 201)
    conflicts_409 = sum(1 for code, _ in outcomes if code == 409)
    other_errors = sum(1 for code, _ in outcomes if code not in (201, 409))
    winning_pnr = next((pnr for code, pnr in outcomes if code == 201), None)

    return SimulateRaceResponse(
        seat_number=req.seat_number,
        total_requests=req.concurrency,
        confirmed=confirmed,
        conflicts_409=conflicts_409,
        other_errors=other_errors,
        elapsed_ms=elapsed_ms,
        winning_pnr=winning_pnr,
    )


def seed_demo_partial_bookings(
    db: Session, target_date: Optional[date] = None
) -> int:
    """
    Idempotently seed realistic partial-segment and full-route showcase bookings
    for today's date on train 12952 (Coaches B1 and A4) so the explorer opens with
    live mixed segment availability.
    """
    journey_day = target_date or date.today()
    train = db.scalar(
        select(Train)
        .options(joinedload(Train.stops))
        .where(Train.train_number == "12952")
    )
    if train is None or len(train.stops) < 7:
        return 0

    system_user = ensure_system_seed_user(db)
    existing_seed = db.scalar(
        select(Booking.id)
        .where(
            Booking.train_id == train.id,
            Booking.journey_date == journey_day,
            Booking.user_id == system_user.id,
        )
        .limit(1)
    )
    if existing_seed is not None:
        return 0

    # Seed specs: (coach_code, seat_number, from_stop, to_stop, passenger_name, age)
    specs = [
        ("B1", 15, 1, 2, "Aarav Mehta", 34),      # NDLS -> KOTA (leaves KOTA -> MMCT free)
        ("B1", 22, 3, 7, "Priya Nair", 29),       # RTM -> MMCT (leaves NDLS -> RTM free)
        ("B1", 47, 1, 3, "Vikram Joshi", 41),     # NDLS -> RTM (leaves RTM -> MMCT free)
        ("B1", 3, 1, 7, "Sunita Kulkarni", 63),   # Full route NDLS -> MMCT
        ("B1", 4, 1, 7, "Rajesh Kulkarni", 66),   # Full route NDLS -> MMCT
        ("A4", 11, 1, 3, "Neha Kapoor", 31),      # NDLS -> RTM in 2AC
        ("A4", 43, 2, 5, "Kabir Rao", 37),        # KOTA -> ST on Bay 8 half-bay
    ]

    inserted = 0
    now = utcnow()
    for coach_code, seat_num, from_seq, to_seq, name, age in specs:
        overlap = db.scalar(
            select(Booking.id)
            .where(
                and_(
                    Booking.train_id == train.id,
                    Booking.journey_date == journey_day,
                    Booking.coach_code == coach_code,
                    Booking.seat_number == seat_num,
                    Booking.status == "CONFIRMED",
                    Booking.from_stop_order < to_seq,
                    Booking.to_stop_order > from_seq,
                )
            )
            .limit(1)
        )
        if overlap is not None:
            continue

        pnr = _generate_unique_pnr(db)
        db.add(
            Booking(
                pnr=pnr,
                user_id=system_user.id,
                train_id=train.id,
                journey_date=journey_day,
                coach_code=coach_code,
                seat_number=seat_num,
                from_stop_order=from_seq,
                to_stop_order=to_seq,
                passenger_name=name,
                passenger_age=age,
                status="CONFIRMED",
                created_at=now,
            )
        )
        inserted += 1

    if inserted > 0:
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            return 0
    return inserted
