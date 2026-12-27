"""Isolated SQLite test database and FastAPI TestClient fixtures."""

from pathlib import Path
import sys
from typing import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

# Ensure backend/ is importable as root for `app.*`
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.database import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
import app.services.booking_service as booking_service_mod  # noqa: E402
from app.services.auth_service import ensure_demo_user  # noqa: E402
from app.services.rail_api import seed_all_trains  # noqa: E402


@pytest.fixture()
def test_session_factory(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "test_railview.db"
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON;")
        cur.execute("PRAGMA journal_mode=WAL;")
        cur.execute("PRAGMA busy_timeout=30000;")
        cur.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    with TestingSessionLocal() as db:
        seed_all_trains(db)
        ensure_demo_user(db)

    monkeypatch.setattr(booking_service_mod, "SessionLocal", TestingSessionLocal)

    yield TestingSessionLocal
    engine.dispose()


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
