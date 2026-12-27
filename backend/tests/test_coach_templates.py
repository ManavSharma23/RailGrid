"""Tests for deterministic coach template geometry and stateless seat lookup."""

from fastapi.testclient import TestClient

from app.services.coach_templates import generate_coach_template


def test_coach_template_seat_counts() -> None:
    bays_3a, seats_3a = generate_coach_template("3A")
    assert bays_3a == 9
    assert len(seats_3a) == 72

    bays_sl, seats_sl = generate_coach_template("SL")
    assert bays_sl == 9
    assert len(seats_sl) == 72

    bays_2a, seats_2a = generate_coach_template("2A")
    assert bays_2a == 8
    assert len(seats_2a) == 46

    bays_1a, seats_1a = generate_coach_template("1A")
    assert bays_1a == 5
    assert len(seats_1a) == 18

    bays_cc, seats_cc = generate_coach_template("CC")
    assert bays_cc == 16
    assert len(seats_cc) == 78


def test_boundary_seats_and_washroom_flags_3a() -> None:
    _, seats = generate_coach_template("3A")
    by_num = {s.seat_number: s for s in seats}

    # Seat 1: Bay 1 Lower Berth, near washroom
    assert by_num[1].bay == 1
    assert by_num[1].berth_type == "LB"
    assert by_num[1].tier == "LOWER"
    assert by_num[1].side == "MAIN"
    assert by_num[1].near_washroom is True
    assert by_num[1].is_window is True

    # Seat 7: Bay 1 Side Lower
    assert by_num[7].bay == 1
    assert by_num[7].berth_type == "SL"
    assert by_num[7].tier == "LOWER"
    assert by_num[7].side == "SIDE"
    assert by_num[7].near_washroom is True

    # Seat 8: Bay 1 Side Upper
    assert by_num[8].bay == 1
    assert by_num[8].berth_type == "SU"
    assert by_num[8].tier == "UPPER"
    assert by_num[8].side == "SIDE"

    # Seat 47: Bay 6, pos 7 -> Side Lower, NOT near washroom
    assert by_num[47].bay == 6
    assert by_num[47].berth_type == "SL"
    assert by_num[47].near_washroom is False

    # Seat 72: Bay 9 Side Upper, near washroom
    assert by_num[72].bay == 9
    assert by_num[72].berth_type == "SU"
    assert by_num[72].near_washroom is True


def test_stateless_lookup_endpoint(client: TestClient) -> None:
    ok = client.get("/api/coaches/lookup?coach_type=3A&seat_number=47")
    assert ok.status_code == 200
    body = ok.json()
    assert body["berth_type"] == "SL"
    assert body["bay"] == 6

    bad = client.get("/api/coaches/lookup?coach_type=1A&seat_number=47")
    assert bad.status_code == 400
