"""FastAPI application entrypoint, CORS configuration, and lifespan DB seeding."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.routers import auth, bookings, coaches, trains
from app.services.auth_service import ensure_demo_user
from app.services.booking_service import seed_demo_partial_bookings
from app.services.rail_api import seed_all_trains


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Create tables if needed and ensure seed trains, demo user, and sample partial bookings exist."""
    Base.metadata.create_all(bind=engine)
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
def health_check() -> dict[str, str]:
    return {"status": "ok"}
