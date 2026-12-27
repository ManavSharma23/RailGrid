"""SQLAlchemy 2.0 engine, pooled cloud DB SSL handling, and SQLite concurrency guard."""

from contextlib import contextmanager
from datetime import date
import ssl
import threading
from typing import Any, Generator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

settings = get_settings()

MANAGED_TLS_HOST_SUFFIXES = (
    ".aivencloud.com",
    ".tidbcloud.com",
    ".psdb.cloud",
)


class Base(DeclarativeBase):
    """Base declarative class for all ORM models."""


def _prepare_engine_url_and_args(
    database_url: str, db_ssl_mode: str = ""
) -> tuple[str, dict[str, Any]]:
    """Strip non-driver TLS query flags and build driver-specific SSL connect_args."""
    if database_url.startswith("sqlite"):
        return database_url, {"check_same_thread": False, "timeout": 30}

    parts = urlsplit(database_url)
    query_pairs = parse_qsl(parts.query, keep_blank_values=True)
    cleaned_pairs: list[tuple[str, str]] = []
    url_ssl_mode = ""

    is_mysql = parts.scheme.startswith("mysql")
    for key, val in query_pairs:
        lowered = key.lower()
        if is_mysql and lowered in {"ssl-mode", "ssl_mode", "sslmode"}:
            url_ssl_mode = val.strip().lower()
            continue
        cleaned_pairs.append((key, val))

    normalized_url = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(cleaned_pairs), parts.fragment)
    )

    connect_args: dict[str, Any] = {}
    effective_ssl = (db_ssl_mode or url_ssl_mode).strip().lower()
    hostname = (parts.hostname or "").lower()

    if is_mysql:
        if not effective_ssl and hostname.endswith(MANAGED_TLS_HOST_SUFFIXES):
            effective_ssl = "required"

        if effective_ssl and effective_ssl not in {"disable", "disabled", "false", "0", "off"}:
            ctx = ssl.create_default_context()
            if effective_ssl in {"require", "required", "true", "1", "preferred"}:
                # Encrypt transport cleanly even when cloud providers use custom CA chains
                ctx.check_hostname = False
                ctx.verify_mode = ssl.CERT_NONE
            connect_args["ssl"] = ctx
    elif parts.scheme.startswith("postgresql") and effective_ssl:
        has_sslmode = any(k.lower() == "sslmode" for k, _ in cleaned_pairs)
        if not has_sslmode:
            connect_args["sslmode"] = "require" if effective_ssl == "required" else effective_ssl

    return normalized_url, connect_args


def _build_engine(database_url: str, db_ssl_mode: str = "") -> Engine:
    final_url, connect_args = _prepare_engine_url_and_args(database_url, db_ssl_mode)

    if final_url.startswith("sqlite"):
        eng = create_engine(
            final_url,
            connect_args=connect_args,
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

    engine_kwargs: dict[str, Any] = {
        "pool_pre_ping": True,
        "pool_recycle": 280,
        "pool_size": 20,
        "max_overflow": 20,
    }
    if connect_args:
        engine_kwargs["connect_args"] = connect_args

    return create_engine(final_url, **engine_kwargs)


engine = _build_engine(settings.DATABASE_URL, settings.DB_SSL_MODE)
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
    """Serialize mutations per coach on SQLite; MySQL/Postgres use row-level SELECT ... FOR UPDATE."""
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
