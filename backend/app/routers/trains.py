"""Train search and cache-aside detail endpoints."""

from datetime import date
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas import TrainCoachOut, TrainDetailOut, TrainSearchResult, TrainStopOut
from app.services.booking_service import get_coach_availability_counts, lazy_cleanup_expired_locks
from app.services.rail_api import resolve_train, search_trains

router = APIRouter(prefix="/api/trains", tags=["Trains"])


@router.get("/search", response_model=list[TrainSearchResult])
def search_trains_endpoint(
    db: Annotated[Session, Depends(get_db)],
    q: str = Query(default="", max_length=60),
) -> list[TrainSearchResult]:
    trains = search_trains(db, q)
    return [TrainSearchResult.model_validate(t) for t in trains]


@router.get("/{train_number}", response_model=TrainDetailOut)
async def get_train_detail(
    train_number: str,
    db: Annotated[Session, Depends(get_db)],
    journey_date: Optional[date] = Query(default=None),
    from_stop: Optional[int] = Query(default=None, ge=1),
    to_stop: Optional[int] = Query(default=None, ge=2),
) -> TrainDetailOut:
    train = await resolve_train(db, train_number)
    if train is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Train {train_number} not found",
        )

    stops = sorted(train.stops, key=lambda s: s.stop_order)
    if not stops:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Train {train_number} has no route stops",
        )

    effective_date = journey_date or date.today()
    effective_from = from_stop if from_stop is not None else stops[0].stop_order
    effective_to = to_stop if to_stop is not None else stops[-1].stop_order

    if effective_from >= effective_to:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="from_stop must be strictly less than to_stop",
        )

    lazy_cleanup_expired_locks(db)
    db.commit()
    unavailable_counts = get_coach_availability_counts(
        db, train.id, effective_date, effective_from, effective_to
    )

    coaches_out: list[TrainCoachOut] = []
    for coach in sorted(train.coaches, key=lambda c: c.position):
        if coach.is_bookable:
            taken = unavailable_counts.get(coach.coach_code, 0)
            avail: Optional[int] = max(0, coach.total_seats - taken)
        else:
            avail = None
        coaches_out.append(
            TrainCoachOut(
                position=coach.position,
                coach_code=coach.coach_code,
                coach_type=coach.coach_type,
                display_badge=coach.display_badge,
                is_bookable=coach.is_bookable,
                total_seats=coach.total_seats,
                available_seats=avail,
            )
        )

    return TrainDetailOut(
        train_number=train.train_number,
        train_name=train.train_name,
        source_code=train.source_code,
        dest_code=train.dest_code,
        data_source=train.data_source,
        stops=[TrainStopOut.model_validate(s) for s in stops],
        coaches=coaches_out,
    )
