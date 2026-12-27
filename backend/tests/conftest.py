"""Isolated test database (MySQL 8.0 when configured, cleanly reset per test) and FastAPI TestClient fixtures."""

import os
from pathlib import Path
import sys
from typing import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

# Ensure backend/ is importable as root for `app.*`
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import Settings, get_settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
import app.main as main_mod  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Booking, SeatLock, User  # noqa: E402
import app.services.booking_service as booking_service_mod  # noqa: E402
from app.services.auth_service import ensure_demo_user  # noqa: E402
from app.services.rail_api import seed_all_trains  # noqa: E402


def _resolve_test_database_url(tmp_path: Path) -> str:
    explicit = os.environ.get("TEST_DATABASE_URL", "").strip()
    if explicit:
        return Settings.normalize_database_url(explicit)

    settings = get_settings()
    if settings.DATABASE_URL.startswith("mysql"):
        parsed = make_url(settings.DATABASE_URL)
        db_name = parsed.database or "railview"
        test_db = db_name if db_name.endswith("_test") else f"{db_name}_test"
        return parsed.set(database=test_db).render_as_string(hide_password=False)

    return f"sqlite:///{tmp_path / 'test_railview.db'}"


@pytest.fixture(scope="session")
def test_engine(tmp_path_factory: pytest.TempPathFactory):
    tmp_dir = tmp_path_factory.mktemp("railview_tests")
    db_url = _resolve_test_database_url(tmp_dir)
    if db_url.startswith("sqlite"):
        engine = create_engine(
            db_url,
            connect_args={"check_same_thread": False, "timeout": 30},
        )
    else:
        engine = create_engine(
            db_url,
            pool_pre_ping=True,
            pool_size=25,
            max_overflow=15,
        )

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    with TestingSessionLocal() as db:
        seed_all_trains(db)
        ensure_demo_user(db)

    yield engine
    engine.dispose()


@pytest.fixture()
def test_session_factory(test_engine, monkeypatch: pytest.MonkeyPatch):
    TestingSessionLocal = sessionmaker(
        bind=test_engine, autoflush=False, expire_on_commit=False
    )
    with TestingSessionLocal() as db:
        db.execute(delete(SeatLock))
        db.execute(delete(Booking))
        db.execute(delete(User).where(User.email != "demo@railview.in"))
        db.commit()
        ensure_demo_user(db)

    monkeypatch.setattr(booking_service_mod, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr(main_mod, "engine", test_engine)
    monkeypatch.setattr(main_mod, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr(main_mod, "seed_all_trains", lambda _db: 0)
    monkeypatch.setattr(main_mod, "seed_demo_partial_bookings", lambda _db: 0)
    return TestingSessionLocal


@pytest.fixture()
def db_session(test_session_factory) -> Generator[Session, None, None]:
    with test_session_factory() as db:
        yield db


@pytest.fixture()
def client(test_session_factory) -> Generator[TestClient, None, None]:
    def _override_get_db() -> Generator[Session, None, None]:
        with test_session_factory() as db:
            yield db

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture()
def demo_headers(client: TestClient) -> dict[str, str]:
    resp = client.post("/api/auth/demo")
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
