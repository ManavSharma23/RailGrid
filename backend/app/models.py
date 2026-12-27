"""SQLAlchemy 2.0 ORM models for RailView."""

from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(160), nullable=False, unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(100), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    bookings: Mapped[list["Booking"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    seat_locks: Mapped[list["SeatLock"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class Train(Base):
    __tablename__ = "trains"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    train_number: Mapped[str] = mapped_column(String(10), nullable=False, unique=True, index=True)
    train_name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    source_code: Mapped[str] = mapped_column(String(10), nullable=False)
    dest_code: Mapped[str] = mapped_column(String(10), nullable=False)
    data_source: Mapped[str] = mapped_column(String(10), nullable=False, default="SEED")
    cached_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    stops: Mapped[list["TrainStop"]] = relationship(
        back_populates="train", cascade="all, delete-orphan", order_by="TrainStop.stop_order"
    )
    coaches: Mapped[list["TrainCoach"]] = relationship(
        back_populates="train", cascade="all, delete-orphan", order_by="TrainCoach.position"
    )


class TrainStop(Base):
    __tablename__ = "train_stops"
    __table_args__ = (
        UniqueConstraint("train_id", "stop_order", name="uq_train_stop_order"),
        Index("idx_stops_train_code", "train_id", "station_code"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    train_id: Mapped[int] = mapped_column(ForeignKey("trains.id", ondelete="CASCADE"), nullable=False)
    stop_order: Mapped[int] = mapped_column(Integer, nullable=False)
    station_code: Mapped[str] = mapped_column(String(10), nullable=False)
    station_name: Mapped[str] = mapped_column(String(100), nullable=False)
    arrival_time: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    departure_time: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    distance_km: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    train: Mapped["Train"] = relationship(back_populates="stops")


class TrainCoach(Base):
    __tablename__ = "train_coaches"
    __table_args__ = (
        UniqueConstraint("train_id", "position", name="uq_train_coach_pos"),
        UniqueConstraint("train_id", "coach_code", name="uq_train_coach_code"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    train_id: Mapped[int] = mapped_column(ForeignKey("trains.id", ondelete="CASCADE"), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    coach_code: Mapped[str] = mapped_column(String(10), nullable=False)
    coach_type: Mapped[str] = mapped_column(String(10), nullable=False)
    display_badge: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    is_bookable: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    total_seats: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    train: Mapped["Train"] = relationship(back_populates="coaches")


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("from_stop_order < to_stop_order", name="chk_booking_stops"),
        Index(
            "idx_booking_segment",
            "train_id",
            "journey_date",
            "coach_code",
            "status",
            "seat_number",
            "from_stop_order",
            "to_stop_order",
        ),
        Index("idx_booking_user", "user_id", "created_at"),
        Index("idx_booking_pnr", "pnr"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    pnr: Mapped[str] = mapped_column(String(12), nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    train_id: Mapped[int] = mapped_column(ForeignKey("trains.id", ondelete="CASCADE"), nullable=False)
    journey_date: Mapped[date] = mapped_column(Date, nullable=False)
    coach_code: Mapped[str] = mapped_column(String(10), nullable=False)
    seat_number: Mapped[int] = mapped_column(Integer, nullable=False)
    from_stop_order: Mapped[int] = mapped_column(Integer, nullable=False)
    to_stop_order: Mapped[int] = mapped_column(Integer, nullable=False)
    passenger_name: Mapped[str] = mapped_column(String(100), nullable=False)
    passenger_age: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="CONFIRMED")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="bookings")
    train: Mapped["Train"] = relationship()


class SeatLock(Base):
    __tablename__ = "seat_locks"
    __table_args__ = (
        CheckConstraint("from_stop_order < to_stop_order", name="chk_lock_stops"),
        Index(
            "idx_lock_segment",
            "train_id",
            "journey_date",
            "coach_code",
            "seat_number",
            "expires_at",
        ),
        Index("idx_lock_user", "user_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    train_id: Mapped[int] = mapped_column(ForeignKey("trains.id", ondelete="CASCADE"), nullable=False)
    journey_date: Mapped[date] = mapped_column(Date, nullable=False)
    coach_code: Mapped[str] = mapped_column(String(10), nullable=False)
    seat_number: Mapped[int] = mapped_column(Integer, nullable=False)
    from_stop_order: Mapped[int] = mapped_column(Integer, nullable=False)
    to_stop_order: Mapped[int] = mapped_column(Integer, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    user: Mapped["User"] = relationship(back_populates="seat_locks")
