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


def test_railradar_normalization_and_extra_coach_codes() -> None:
    from app.services.rail_api import normalize_coach_code, normalize_railradar_payload

    assert normalize_coach_code("ENG") == ("LOCO", "LOCO", None, False, 0)
    assert normalize_coach_code("AE1") == ("AE1", "2A", None, True, 46)
    assert normalize_coach_code("LPR") == ("LPR", "EOG", None, False, 0)
    assert normalize_coach_code("VP") == ("VP", "SLR", None, False, 0)

    normalized = normalize_railradar_payload(
        "12919",
        {
            "success": True,
            "data": {
                "train": {
                    "number": "12919",
                    "name": "Malwa SF Express",
                    "source": {"code": "DADN"},
                    "destination": {"code": "SVDK"},
                    "coachPosition": "ENG-LPR-B1-A1-VP",
                },
                "route": [
                    {
                        "sequence": 1,
                        "station": {"code": "DADN", "name": "Dr. Ambedkar Nagar"},
                        "departure": "11:50",
                        "distance": 0,
                    },
                    {
                        "sequence": 2,
                        "station": {"code": "INDB", "name": "Indore Jn"},
                        "arrival": "12:05",
                        "departure": "12:15",
                        "distance": 21.1,
                    },
                ],
            },
        },
    )
    assert normalized is not None
    assert normalized["train_number"] == "12919"
    assert len(normalized["stops"]) == 2
    assert normalized["coaches"] == ["ENG", "LPR", "B1", "A1", "VP"]


def test_health_check_and_production_config_normalization(client: TestClient) -> None:
    from app.config import Settings
    from app.database import _prepare_engine_url_and_args

    resp = client.get("/api/health")
    assert resp.status_code == 200
    health = resp.json()
    assert health["status"] == "ok"
    assert health["db"] in {"mysql", "sqlite", "postgresql"}

    assert Settings.normalize_database_url("mysql://u:p@host:3306/db") == "mysql+pymysql://u:p@host:3306/db"
    assert Settings.normalize_database_url("postgres://u:p@host:5432/db") == "postgresql+psycopg://u:p@host:5432/db"

    cfg = Settings(
        CORS_ORIGINS="https://railview.vercel.app/, http://localhost:5173/ ",
        ENVIRONMENT="production",
        JWT_SECRET_KEY="railview-dev-secret-change-in-production",
    )
    assert cfg.cors_origin_list == ["https://railview.vercel.app", "http://localhost:5173"]
    assert cfg.is_production is True
    assert cfg.has_insecure_jwt_secret is True

    cleaned_url, connect_args = _prepare_engine_url_and_args(
        "mysql+pymysql://avnadmin:pass@db.aivencloud.com:25060/defaultdb?ssl-mode=REQUIRED"
    )
    assert "ssl-mode" not in cleaned_url
    assert "ssl" in connect_args

