"""Tests for JWT authentication, demo login, and booking ownership enforcement."""

from datetime import date
from fastapi.testclient import TestClient


def test_register_login_and_duplicate_conflict(client: TestClient) -> None:
    payload = {
        "email": "ananya@example.com",
        "full_name": "Ananya Iyer",
        "password": "securepassword123",
    }
    reg = client.post("/api/auth/register", json=payload)
    assert reg.status_code == 201
    data = reg.json()
    assert data["user"]["email"] == "ananya@example.com"
    assert data["access_token"]

    # Duplicate email -> 409
    dup = client.post("/api/auth/register", json=payload)
    assert dup.status_code == 409

    # Valid login -> 200
    login_ok = client.post(
        "/api/auth/login",
        json={"email": "ananya@example.com", "password": "securepassword123"},
    )
    assert login_ok.status_code == 200
    token = login_ok.json()["access_token"]

    # Wrong password -> 401
    login_bad = client.post(
        "/api/auth/login",
        json={"email": "ananya@example.com", "password": "wrongpassword"},
    )
    assert login_bad.status_code == 401

    # /me with JWT -> 200; without JWT -> 401
    me_unauth = client.get("/api/auth/me")
    assert me_unauth.status_code == 401

    me_auth = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_auth.status_code == 200
    assert me_auth.json()["full_name"] == "Ananya Iyer"


def test_demo_login_and_protected_endpoints_require_jwt(client: TestClient) -> None:
    # Protected endpoint without token -> 401
    unauth_my = client.get("/api/bookings/my")
    assert unauth_my.status_code == 401

    demo = client.post("/api/auth/demo")
    assert demo.status_code == 200
    assert demo.json()["user"]["email"] == "demo@railview.in"


def test_cannot_cancel_another_users_booking_returns_403(client: TestClient) -> None:
    # User A (demo) books a seat
    demo_resp = client.post("/api/auth/demo")
    headers_a = {"Authorization": f"Bearer {demo_resp.json()['access_token']}"}

    booking_resp = client.post(
        "/api/bookings/confirm",
        headers=headers_a,
        json={
            "train_number": "12952",
            "journey_date": date.today().isoformat(),
            "coach_code": "B1",
            "from_stop_order": 1,
            "to_stop_order": 4,
            "passengers": [
                {"seat_number": 12, "passenger_name": "Demo Traveler", "passenger_age": 34}
            ],
        },
    )
    assert booking_resp.status_code == 201
    pnr = booking_resp.json()["pnr"]

    # User B registers and tries to cancel User A's PNR -> 403 Forbidden
    reg_b = client.post(
        "/api/auth/register",
        json={
            "email": "intruder@example.com",
            "full_name": "Other User",
            "password": "password123",
        },
    )
    headers_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    cancel_by_b = client.post(f"/api/bookings/{pnr}/cancel", headers=headers_b)
    assert cancel_by_b.status_code == 403

    # User A cancels their own PNR -> 200
    cancel_by_a = client.post(f"/api/bookings/{pnr}/cancel", headers=headers_a)
    assert cancel_by_a.status_code == 200
    assert cancel_by_a.json()["status"] == "CANCELLED"
