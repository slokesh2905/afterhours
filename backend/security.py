import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import AccessToken, User


_hasher = PasswordHasher()
_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def password_matches(encoded: str, password: str) -> bool:
    try:
        return _hasher.verify(encoded, password)
    except VerifyMismatchError:
        return False


def utc_now():
    return datetime.now(UTC)


def database(request: Request):
    with Session(request.app.state.engine, expire_on_commit=False) as db:
        yield db


def token_digest(raw: str) -> str:
    return hashlib.sha256(raw.encode("ascii")).hexdigest()


def issue_token(db: Session, user: User) -> dict:
    raw = secrets.token_urlsafe(32)
    db.add(AccessToken(digest=token_digest(raw), user_id=user.id, expires_at=utc_now() + timedelta(days=7)))
    db.commit()
    return {
        "access_token": raw,
        "token_type": "bearer",
        "user": {"id": user.id, "email": user.email, "name": user.name, "role": user.role},
    }


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(_bearer), db: Session = Depends(database)):
    if credentials and credentials.credentials.isascii():
        user = db.scalar(
            select(User).join(AccessToken).where(
                AccessToken.digest == token_digest(credentials.credentials),
                AccessToken.expires_at > utc_now(),
            )
        )
        if user:
            return user
    raise HTTPException(401, "Please sign in to continue.", headers={"WWW-Authenticate": "Bearer"})


def administrator(user: User = Depends(current_user)):
    if user.role != "admin":
        raise HTTPException(403, "Administrator access is required.")
    return user
