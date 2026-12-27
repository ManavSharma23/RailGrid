"""Pydantic v2 request and response DTOs for RailView API."""

from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


# --- Auth ---

class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str
    created_at: datetime


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=100)
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- Trains & Coaches ---

class TrainSearchResult(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    train_number: str
    train_name: str
    source_code: str
    dest_code: str
    data_source: str


class TrainStopOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    stop_order: int
    station_code: str
    station_name: str
    arrival_time: Optional[str] = None
    departure_time: Optional[str] = None
    distance_km: int = 0


class TrainCoachOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    position: int
    coach_code: str
    coach_type: str
    display_badge: Optional[str] = None
    is_bookable: bool
    total_seats: int
    available_seats: Optional[int] = None


class TrainDetailOut(BaseModel):
    train_number: str
    train_name: str
    source_code: str
    dest_code: str
    data_source: str
    stops: list[TrainStopOut]
    coaches: list[TrainCoachOut]


# --- 3D-Ready Seat Spatial Contract ---

SeatStatus = Literal["AVAILABLE", "SELECTED", "HELD", "BOOKED"]


class OccupiedSegment(BaseModel):
    from_seq: int
    to_seq: int
    from_code: str
    to_code: str
    kind: Literal["BOOKED", "HELD", "YOUR_HOLD"]


class SeatTemplate(BaseModel):
    seat_number: int
    bay: int
    berth_type: str
    tier: Literal["LOWER", "MIDDLE", "UPPER"]
    side: Literal["MAIN", "SIDE"]
    position_in_bay: int
    near_washroom: bool
    has_socket: bool
    is_window: bool
    is_emergency_window: bool
    daytime_note: str


class SeatItem(SeatTemplate):
    status: SeatStatus
    hold_expires_at: Optional[datetime] = None
    occupied_segments: list[OccupiedSegment] = Field(default_factory=list)


class CoachLayoutOut(BaseModel):
    train_number: str
    train_name: str
    journey_date: date
    from_stop_order: int
    to_stop_order: int
    coach_code: str
    coach_type: str
    display_badge: Optional[str] = None
    total_seats: int
    available_count: int
    held_count: int
    booked_count: int
    selected_count: int
    total_bays: int
    seats: list[SeatItem]


# --- Bookings, Holds, Recommendations & Simulator ---

class HoldRequest(BaseModel):
    train_number: str = Field(min_length=3, max_length=10)
    journey_date: date
    coach_code: str = Field(min_length=1, max_length=10)
    seat_numbers: list[int] = Field(min_length=1, max_length=6)
    from_stop_order: int = Field(ge=1)
    to_stop_order: int = Field(ge=2)

    @model_validator(mode="after")
    def validate_stops(self) -> "HoldRequest":
        if self.from_stop_order >= self.to_stop_order:
            raise ValueError("from_stop_order must be strictly less than to_stop_order")
        return self


class HoldResponse(BaseModel):
    coach_code: str
    held_seats: list[int]
    expires_at: datetime


class ReleaseHoldRequest(BaseModel):
    train_number: str = Field(min_length=3, max_length=10)
    journey_date: date
    coach_code: str = Field(min_length=1, max_length=10)
    seat_numbers: list[int] = Field(min_length=1, max_length=6)
    from_stop_order: int = Field(ge=1)
    to_stop_order: int = Field(ge=2)


class PassengerInput(BaseModel):
    seat_number: int = Field(ge=1)
    passenger_name: str = Field(min_length=2, max_length=100)
    passenger_age: int = Field(ge=1, le=120)


class ConfirmBookingRequest(BaseModel):
    train_number: str = Field(min_length=3, max_length=10)
    journey_date: date
    coach_code: str = Field(min_length=1, max_length=10)
    from_stop_order: int = Field(ge=1)
    to_stop_order: int = Field(ge=2)
    passengers: list[PassengerInput] = Field(min_length=1, max_length=6)

    @model_validator(mode="after")
    def validate_stops_and_seats(self) -> "ConfirmBookingRequest":
        if self.from_stop_order >= self.to_stop_order:
            raise ValueError("from_stop_order must be strictly less than to_stop_order")
        seats = [p.seat_number for p in self.passengers]
        if len(seats) != len(set(seats)):
            raise ValueError("Duplicate seat_number in passengers list")
        return self


class BookedSeatDetail(BaseModel):
    seat_number: int
    passenger_name: str
    passenger_age: int
    berth_type: str


class BookingReceiptOut(BaseModel):
    pnr: str
    status: str
    train_number: str
    train_name: str
    journey_date: date
    coach_code: str
    from_stop_order: int
    from_station_code: str
    from_station_name: str
    to_stop_order: int
    to_station_code: str
    to_station_name: str
    created_at: datetime
    passengers: list[BookedSeatDetail]


class RecommendRequest(BaseModel):
    train_number: str = Field(min_length=3, max_length=10)
    journey_date: date
    coach_code: str = Field(min_length=1, max_length=10)
    from_stop_order: int = Field(ge=1)
    to_stop_order: int = Field(ge=2)
    passenger_count: int = Field(ge=1, le=6)
    senior_count: int = Field(ge=0, le=6)
    prefer_same_bay: bool = True
    away_from_washroom: bool = True
    prefer_side_berths: bool = False

    @model_validator(mode="after")
    def validate_inputs(self) -> "RecommendRequest":
        if self.from_stop_order >= self.to_stop_order:
            raise ValueError("from_stop_order must be strictly less than to_stop_order")
        if self.senior_count > self.passenger_count:
            raise ValueError("senior_count cannot exceed passenger_count")
        return self


class RecommendationCluster(BaseModel):
    rank: int
    score: int
    bays: list[int]
    seat_numbers: list[int]
    berth_summary: list[str]
    reasons: list[str]


class RecommendResponse(BaseModel):
    coach_code: str
    recommendations: list[RecommendationCluster]


class SimulateRaceRequest(BaseModel):
    train_number: str = Field(min_length=3, max_length=10)
    journey_date: date
    coach_code: str = Field(min_length=1, max_length=10)
    seat_number: int = Field(ge=1)
    from_stop_order: int = Field(ge=1)
    to_stop_order: int = Field(ge=2)
    concurrency: int = Field(default=20, ge=2, le=50)

    @model_validator(mode="after")
    def validate_stops(self) -> "SimulateRaceRequest":
        if self.from_stop_order >= self.to_stop_order:
            raise ValueError("from_stop_order must be strictly less than to_stop_order")
        return self


class SimulateRaceResponse(BaseModel):
    seat_number: int
    total_requests: int
    confirmed: int
    conflicts_409: int
    other_errors: int
    elapsed_ms: float
    winning_pnr: Optional[str] = None
