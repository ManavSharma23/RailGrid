"""Bookings, temporary holds, cancellation, smart recommender, and race simulator endpoints."""

from typing import Annotated

from fastapi import APIRouter, Body, Depends, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.schemas import (
    BookingReceiptOut,
    ConfirmBookingRequest,
    HoldRequest,
    HoldResponse,
    RecommendRequest,
    RecommendResponse,
    ReleaseHoldRequest,
    SimulateRaceRequest,
    SimulateRaceResponse,
)
from app.services.booking_service import (
    cancel_booking,
    confirm_booking,
    get_user_bookings,
    hold_seats,
    release_holds,
    simulate_race,
)
from app.services.recommender import recommend_group_seats

router = APIRouter(prefix="/api/bookings", tags=["Bookings"])


@router.post("/hold", response_model=HoldResponse)
def hold_seats_endpoint(
    payload: HoldRequest,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> HoldResponse:
    return hold_seats(db, payload, current_user)


@router.delete("/hold")
def release_hold_endpoint(
    payload: Annotated[ReleaseHoldRequest, Body()],
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> dict[str, int]:
    return release_holds(db, payload, current_user)


@router.post("/confirm", response_model=BookingReceiptOut, status_code=status.HTTP_201_CREATED)
def confirm_booking_endpoint(
    payload: ConfirmBookingRequest,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> BookingReceiptOut:
    return confirm_booking(db, payload, current_user)


@router.get("/my", response_model=list[BookingReceiptOut])
def my_bookings_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[BookingReceiptOut]:
    return get_user_bookings(db, current_user)


@router.post("/{pnr}/cancel", response_model=BookingReceiptOut)
def cancel_booking_endpoint(
    pnr: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> BookingReceiptOut:
    return cancel_booking(db, pnr, current_user)


@router.post("/recommend", response_model=RecommendResponse)
def recommend_seats_endpoint(
    payload: RecommendRequest,
    db: Annotated[Session, Depends(get_db)],
) -> RecommendResponse:
    return recommend_group_seats(db, payload)


@router.post("/simulate-race", response_model=SimulateRaceResponse)
def simulate_race_endpoint(
    payload: SimulateRaceRequest,
    current_user: Annotated[User, Depends(get_current_user)],
) -> SimulateRaceResponse:
    return simulate_race(payload, current_user_id=current_user.id)
