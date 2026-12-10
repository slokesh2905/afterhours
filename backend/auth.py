import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import database
from .models import User
from .security import hash_password, issue_token, password_matches

router = APIRouter(prefix="/api/auth", tags=["Accounts"])
_dummy_hash = hash_password("dummy value for uniform failed login checks")


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=256)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        email = value.strip().lower()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
            raise ValueError("Enter a valid email address.")
        return email


class Registration(Credentials):
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=256)

    @field_validator("name")
    @classmethod
    def nonempty_name(cls, value):
        if not value.strip():
            raise ValueError("Enter your name.")
        return value.strip()


@router.post("/register", status_code=201)
def register(body: Registration, db: Session = Depends(database)):
    user = User(email=body.email, name=body.name, password_hash=hash_password(body.password))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account already exists for this email.") from None
    return issue_token(db, user)


@router.post("/login")
def login(body: Credentials, db: Session = Depends(database)):
    user = db.scalar(select(User).where(User.email == body.email))
    verified = password_matches(user.password_hash if user else _dummy_hash, body.password)
    if not verified or not user:
        raise HTTPException(401, "The email or password is incorrect.")
    return issue_token(db, user)
