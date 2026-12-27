"""Coach layout (3D-ready) and stateless Quick Real-Seat Lookup endpoints."""

from datetime import date
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_optional_user
from app.models import User
from app.schemas import CoachLayoutOut, SeatTemplate
from app.services.booking_service import build_coach_layout
from app.services.coach_templates import generate_coach_template

router = APIRouter(tags=["Coaches"])


@router.get(
    "/api/trains/{train_number}/coaches/{coach_code}/layout",
    response_model=CoachLayoutOut,
)
def get_coach_layout(
    train_number: str,
    coach_code: str,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[Optional[User], Depends(get_optional_user)],
    journey_date: date = Query(alias="date"),
    from_stop: int = Query(ge=1),
    to_stop: int = Query(ge=2),
) -> CoachLayoutOut:
    return build_coach_layout(
        db=db,
        train_number=train_number,
        coach_code=coach_code,
        journey_date=journey_date,
        from_stop_order=from_stop,
        to_stop_order=to_stop,
        current_user_id=current_user.id if current_user is not None else None,
    )


@router.get("/api/coaches/lookup", response_model=SeatTemplate)
def lookup_seat_metadata(
    coach_type: str = Query(min_length=2, max_length=4),
    seat_number: int = Query(ge=1, le=100),
) -> SeatTemplate:
    """Stateless Quick Real-Seat Lookup returning exact berth geometry & rules."""
    _, templates = generate_coach_template(coach_type)
    for tpl in templates:
        if tpl.seat_number == seat_number:
            return tpl
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Seat {seat_number} does not exist in coach class {coach_type.upper()} (max {len(templates)})",
    )
