"""Tests for segment-overlap interval rules, temporary holds, cancellation, and recommender."""

from datetime import date
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.services.booking_service import seed_demo_partial_bookings


def test_segment_overlap_adjacent_touch_and_cancellation(
    client: TestClient, demo_headers: dict[str, str]
) -> None:
    today = date.today().isoformat()

    # Book Seat 15 for Stop 1 -> Stop 3
    res = client.post(
        "/api/bookings/confirm",
        headers=demo_headers,
        json={
            "train_number": "12952",
            "journey_date": today,
            "coach_code": "B1",
            "from_stop_order": 1,
            "to_stop_order": 3,
            "passengers": [
                {"seat_number": 15, "passenger_name": "Rohan Verma", "passenger_age": 29}
            ],
        },
    )
    assert res.status_code == 201
    pnr = res.json()["pnr"]

    # Adjacent touch Stop 3 -> Stop 6 must be AVAILABLE
    layout_adjacent = client.get(
        f"/api/trains/12952/coaches/B1/layout?date={today}&from_stop=3&to_stop=6"
    )
    assert layout_adjacent.status_code == 200
    seat15_adj = next(s for s in layout_adjacent.json()["seats"] if s["seat_number"] == 15)
    assert seat15_adj["status"] == "AVAILABLE"

    # Overlapping Stop 2 -> Stop 4 must be BOOKED
    layout_overlap = client.get(
        f"/api/trains/12952/coaches/B1/layout?date={today}&from_stop=2&to_stop=4"
    )
    assert layout_overlap.status_code == 200
    seat15_ov = next(s for s in layout_overlap.json()["seats"] if s["seat_number"] == 15)
    assert seat15_ov["status"] == "BOOKED"

    # Attempting to hold Seat 15 on overlapping Stop 2 -> Stop 4 returns 409
    hold_conflict = client.post(
        "/api/bookings/hold",
        headers=demo_headers,
        json={
            "train_number": "12952",
            "journey_date": today,
            "coach_code": "B1",
            "seat_numbers": [15],
            "from_stop_order": 2,
            "to_stop_order": 4,
        },
    )
    assert hold_conflict.status_code == 409

    # Cancel PNR -> Stop 1 -> Stop 3 & Stop 2 -> Stop 4 immediately become AVAILABLE
    cancel = client.post(f"/api/bookings/{pnr}/cancel", headers=demo_headers)
    assert cancel.status_code == 200

    layout_after = client.get(
        f"/api/trains/12952/coaches/B1/layout?date={today}&from_stop=1&to_stop=3"
    )
    seat15_after = next(s for s in layout_after.json()["seats"] if s["seat_number"] == 15)
    assert seat15_after["status"] == "AVAILABLE"


def test_hold_status_selected_for_owner_and_held_for_other_user(
    client: TestClient, demo_headers: dict[str, str]
) -> None:
    today = date.today().isoformat()

    hold = client.post(
        "/api/bookings/hold",
        headers=demo_headers,
        json={
            "train_number": "12952",
            "journey_date": today,
            "coach_code": "B2",
            "seat_numbers": [25],
            "from_stop_order": 1,
            "to_stop_order": 5,
        },
    )
    assert hold.status_code == 200

    # Owner sees SELECTED
    owner_layout = client.get(
        f"/api/trains/12952/coaches/B2/layout?date={today}&from_stop=1&to_stop=5",
        headers=demo_headers,
    )
    seat25_owner = next(s for s in owner_layout.json()["seats"] if s["seat_number"] == 25)
    assert seat25_owner["status"] == "SELECTED"

    # Guest / other user sees HELD
    guest_layout = client.get(
        f"/api/trains/12952/coaches/B2/layout?date={today}&from_stop=1&to_stop=5"
    )
    seat25_guest = next(s for s in guest_layout.json()["seats"] if s["seat_number"] == 25)
    assert seat25_guest["status"] == "HELD"


def test_smart_group_recommender_prioritizes_seniors_away_from_washroom(
    client: TestClient,
) -> None:
    today = date.today().isoformat()
    resp = client.post(
        "/api/bookings/recommend",
        json={
            "train_number": "12952",
            "journey_date": today,
            "coach_code": "B1",
            "from_stop_order": 1,
            "to_stop_order": 7,
            "passenger_count": 4,
            "senior_count": 2,
            "prefer_same_bay": True,
            "away_from_washroom": True,
            "prefer_side_berths": False,
        },
    )
    assert resp.status_code == 200
    clusters = resp.json()["recommendations"]
    assert len(clusters) == 3
    top = clusters[0]
    assert len(top["seat_numbers"]) == 4
    # Must avoid washroom bays (1 and 9) and keep all 4 in 1 middle bay
    assert len(top["bays"]) == 1
    assert top["bays"][0] not in (1, 9)


def test_occupied_segments_and_seed_partial_idempotency(
    client: TestClient, db_session: Session
) -> None:
    today = date.today().isoformat()

    inserted_first = seed_demo_partial_bookings(db_session)
    assert inserted_first == 7
    # Second call must be a clean no-op
    assert seed_demo_partial_bookings(db_session) == 0

    full_layout = client.get(
        f"/api/trains/12952/coaches/B1/layout?date={today}&from_stop=1&to_stop=7"
    )
    assert full_layout.status_code == 200
    full_data = full_layout.json()
    assert full_data["available_count"] == 67

    seat15_full = next(s for s in full_data["seats"] if s["seat_number"] == 15)
    assert seat15_full["status"] == "BOOKED"
    assert seat15_full["occupied_segments"] == [
        {
            "from_seq": 1,
            "to_seq": 2,
            "from_code": "NDLS",
            "to_code": "KOTA",
            "kind": "BOOKED",
        }
    ]

    # Switching boarding to KOTA (stop 2 -> 7) makes Seat 15 AVAILABLE while keeping NDLS -> KOTA occupied
    kota_layout = client.get(
        f"/api/trains/12952/coaches/B1/layout?date={today}&from_stop=2&to_stop=7"
    )
    assert kota_layout.status_code == 200
    seat15_kota = next(s for s in kota_layout.json()["seats"] if s["seat_number"] == 15)
    assert seat15_kota["status"] == "AVAILABLE"
    assert len(seat15_kota["occupied_segments"]) == 1
    assert seat15_kota["occupied_segments"][0]["from_code"] == "NDLS"
    assert seat15_kota["occupied_segments"][0]["to_code"] == "KOTA"
