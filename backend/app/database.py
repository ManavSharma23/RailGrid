"""SQLAlchemy 2.0 engine, session management, and SQLite concurrency guard."""

from contextlib import contextmanager
from datetime import date
import threading
from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

settings = get_settings()


class Base(DeclarativeBase):
    """Base declarative class for all ORM models."""


def _build_engine(database_url: str) -> Engine:
    if database_url.startswith("sqlite"):
        eng = create_engine(
            database_url,
            connect_args={"check_same_thread": False, "timeout": 30},
            pool_pre_ping=True,
        )

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragmas(dbapi_conn, _connection_record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA busy_timeout=30000;")
            cursor.close()

        return eng

    return create_engine(
        database_url,
        pool_pre_ping=True,
        pool_size=20,
        max_overflow=20,
    )


engine = _build_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

# Process-level coach-keyed reentrant locks for SQLite (since SQLite lacks row-level FOR UPDATE)
_locks_guard = threading.Lock()
_coach_locks: dict[tuple[int, str, str], threading.RLock] = {}


def get_coach_lock(train_id: int, journey_date: date, coach_code: str) -> threading.RLock:
    """Return a deterministic RLock keyed by (train_id, journey_date, coach_code)."""
    key = (train_id, journey_date.isoformat(), coach_code.upper())
    with _locks_guard:
        lock = _coach_locks.get(key)
        if lock is None:
            lock = threading.RLock()
            _coach_locks[key] = lock
        return lock


@contextmanager
def coach_critical_section(
    db: Session, train_id: int, journey_date: date, coach_code: str
) -> Generator[None, None, None]:
    """Serialize mutations per coach on SQLite; MySQL uses row-level SELECT ... FOR UPDATE."""
    dialect = db.bind.dialect.name if db.bind is not None else "sqlite"
    if dialect == "sqlite":
        lock = get_coach_lock(train_id, journey_date, coach_code)
        with lock:
            yield
    else:
        yield


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy Session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
