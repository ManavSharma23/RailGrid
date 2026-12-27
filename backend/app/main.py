"""FastAPI application entrypoint, CORS configuration, DB health check, and idempotent startup seeding."""

from contextlib import asynccontextmanager
import logging
from typing import Annotated

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import Base, SessionLocal, engine, get_db
from app.routers import auth, bookings, coaches, trains
from app.services.auth_service import ensure_demo_user
from app.services.booking_service import seed_demo_partial_bookings
from app.services.rail_api import seed_all_trains

logger = logging.getLogger("railview")


def _ensure_schema_exists() -> None:
    """Probe schema once and only invoke Base.metadata.create_all when tables are missing."""
    with SessionLocal() as probe_db:
        try:
            probe_db.execute(text("SELECT 1 FROM bookings LIMIT 1"))
            return
        except SQLAlchemyError:
            probe_db.rollback()
    Base.metadata.create_all(bind=engine)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Validate production security, ensure schema exists, and idempotently seed starter data."""
    cfg = get_settings()
    if cfg.is_production and cfg.has_insecure_jwt_secret:
        logger.error("Refusing production startup with default/empty JWT_SECRET_KEY")
        raise RuntimeError(
            "JWT_SECRET_KEY must be set to a strong non-default value when ENVIRONMENT=production"
        )
    if cfg.has_insecure_jwt_secret:
        logger.warning(
            "Using development JWT_SECRET_KEY; set a strong secret before deploying."
        )

    _ensure_schema_exists()
    with SessionLocal() as db:
        seed_all_trains(db)
        ensure_demo_user(db)
        seed_demo_partial_bookings(db)
    yield


settings = get_settings()

app = FastAPI(
    title="RailView 2D API",
    description="High-integrity Indian Railways segment reservation and 2D/3D-ready spatial coach engine.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(trains.router)
app.include_router(coaches.router)
app.include_router(bookings.router)


@app.get("/api/health", tags=["Health"])
def health_check(db: Annotated[Session, Depends(get_db)]):
    """Verify live database connectivity before reporting service readiness."""
    try:
        db.execute(text("SELECT 1"))
        dialect = db.bind.dialect.name if db.bind is not None else "unknown"
        return {"status": "ok", "db": dialect}
    except SQLAlchemyError:
        return JSONResponse(
            status_code=503,
            content={"status": "error", "detail": "Database unreachable"},
        )
