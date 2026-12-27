"""Multi-threaded concurrency test proving zero double-bookings under 20 simultaneous threads."""

from datetime import date
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Booking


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
