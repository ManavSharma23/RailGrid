"""Multi-threaded concurrency tests proving zero double-bookings under 20 simultaneous threads."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date
import threading

from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Booking, User
from app.schemas import ConfirmBookingRequest
from app.services.booking_service import confirm_booking


def test_20_concurrent_threads_barrier_direct_locking(
    test_session_factory, db_session: Session
) -> None:
    """Spawn 20 threads synchronized with a Barrier against the real booking transaction."""
    today = date.today()
    demo_user = db_session.scalar(select(User).where(User.email == "demo@railview.in"))
    assert demo_user is not None
    demo_user_id = demo_user.id

    concurrency = 20
    barrier = threading.Barrier(concurrency)
    results_lock = threading.Lock()
    status_codes: list[int] = []

    def worker(idx: int) -> None:
        barrier.wait(timeout=10)
        req = ConfirmBookingRequest(
            train_number="12952",
            journey_date=today,
            coach_code="B4",
            from_stop_order=1,
            to_stop_order=5,
            passengers=[
                {
                    "seat_number": 12,
                    "passenger_name": f"Concurrent Passenger {idx + 1}",
                    "passenger_age": 31,
                }
            ],
        )
        with test_session_factory() as thread_db:
            user = thread_db.get(User, demo_user_id)
            assert user is not None
            try:
                confirm_booking(thread_db, req, user)
                with results_lock:
                    status_codes.append(201)
            except HTTPException as exc:
                with results_lock:
                    status_codes.append(exc.status_code)

    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        futures = [pool.submit(worker, i) for i in range(concurrency)]
        for fut in futures:
            fut.result()

    assert len(status_codes) == 20
    assert status_codes.count(201) == 1
    assert status_codes.count(409) == 19

    # Query with a fresh session after worker commits (avoids MySQL REPEATABLE READ stale snapshot)
    with test_session_factory() as verify_db:
        row_count = verify_db.scalar(
            select(func.count(Booking.id)).where(
                Booking.coach_code == "B4",
                Booking.seat_number == 12,
                Booking.status == "CONFIRMED",
            )
        )
        assert row_count == 1


def test_20_concurrent_threads_single_winner(
    client: TestClient, demo_headers: dict[str, str], db_session: Session
) -> None:
    today = date.today().isoformat()
    resp = client.post(
        "/api/bookings/simulate-race",
        headers=demo_headers,
        json={
            "train_number": "12952",
            "journey_date": today,
            "coach_code": "B3",
            "seat_number": 7,
            "from_stop_order": 1,
            "to_stop_order": 5,
            "concurrency": 20,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_requests"] == 20
    assert data["confirmed"] == 1
    assert data["conflicts_409"] == 19
    assert data["other_errors"] == 0
    assert data["winning_pnr"] is not None

    # Verify exact DB row count == 1 for Seat 7
    row_count = db_session.scalar(
        select(func.count(Booking.id)).where(
            Booking.coach_code == "B3",
            Booking.seat_number == 7,
            Booking.status == "CONFIRMED",
        )
    )
    assert row_count == 1
