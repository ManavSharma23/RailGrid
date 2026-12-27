"""Authentication service: bcrypt hashing, PyJWT tokens, and demo account seeding."""

from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
from fastapi import HTTPException, status
import jwt
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import User

DEMO_EMAIL = "demo@railview.in"
DEMO_PASSWORD = "demo1234"
DEMO_NAME = "Demo Traveler"

SYSTEM_SEED_EMAIL = "system@railview.in"
SYSTEM_SEED_NAME = "RailView Showcase Seed"


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(user: User) -> str:
    """Create a signed HS256 JWT access token for the given user."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "iat": now,
        "exp": now + timedelta(hours=settings.JWT_EXPIRE_HOURS),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    """Decode and validate an HS256 JWT token."""
    settings = get_settings()
    try:
        return jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=["HS256"])
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


def ensure_demo_user(db: Session) -> User:
    """Ensure the pre-seeded demo account exists in the database."""
    user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
    if user is None:
        user = User(
            email=DEMO_EMAIL,
            full_name=DEMO_NAME,
            password_hash=hash_password(DEMO_PASSWORD),
        )
        db.add(user)
        try:
            db.commit()
            db.refresh(user)
        except IntegrityError:
            db.rollback()
            existing = db.scalar(select(User).where(User.email == DEMO_EMAIL))
            if existing is None:
                raise
            return existing
    return user


def ensure_system_seed_user(db: Session) -> User:
    """Ensure the internal showcase user used for startup partial-leg demo bookings exists."""
    user = db.scalar(select(User).where(User.email == SYSTEM_SEED_EMAIL))
    if user is None:
        user = User(
            email=SYSTEM_SEED_EMAIL,
            full_name=SYSTEM_SEED_NAME,
            password_hash=hash_password("railview-system-seed-no-login"),
        )
        db.add(user)
        try:
            db.commit()
            db.refresh(user)
        except IntegrityError:
            db.rollback()
            existing = db.scalar(select(User).where(User.email == SYSTEM_SEED_EMAIL))
            if existing is None:
                raise
            return existing
    return user


def register_user(db: Session, email: str, full_name: str, password: str) -> User:
    """Create a new user or raise 409 Conflict if email is already taken."""
    normalized_email = email.strip().lower()
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )
    user = User(
        email=normalized_email,
        full_name=full_name.strip(),
        password_hash=hash_password(password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def authenticate_user(db: Session, email: str, password: str) -> Optional[User]:
    """Return User if credentials are valid, else None."""
    normalized_email = email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(password, user.password_hash):
        return None
    return user
