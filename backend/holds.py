"""Seat holds: exclusive, expiring reservations that sit between "browsing" and "booked".

Seats the public can book = ``seats_available`` minus every unexpired hold. Holds never
change ``seats_available``; only a confirmed booking does. Every inventory write must
call ``lock_event`` first and read holds only afterwards, so the held total it sees is
the one it is allowed to act on (SQLite only opens a transaction on the first write).
"""

import os
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from .database import database
from .models import Event, SeatHold, User
from .schemas import HoldView, Reserve, as_utc
from .security import current_user, utc_now

router = APIRouter(prefix="/api", tags=["Holds"])

DEFAULT_SECONDS = {"checkout": 300, "offer": 600}
ENV_NAMES = {"checkout": "HOLD_SECONDS", "offer": "OFFER_SECONDS"}


def window(kind: str) -> timedelta:
    # Read at call time so deployments (and tests) can change the windows without a restart.
    return timedelta(seconds=int(os.getenv(ENV_NAMES[kind], DEFAULT_SECONDS[kind])))


def expiry(kind: str, starts_at: datetime, now: datetime) -> datetime:
    """A hold never outlives the event it is for."""
    return min(now + window(kind), as_utc(starts_at))


def lock_event(db: Session, event_id: int):
    """Take the event's write lock and return ``(id, seats_available, starts_at)``, or None.

    A no-op UPDATE: it blocks competing writers until this transaction ends. It returns
    columns, not the entity, so the ORM identity map never holds a stale copy of the row.
    """
    return db.execute(
        update(Event)
        .where(Event.id == event_id)
        .values(seats_available=Event.seats_available)
        .returning(Event.id, Event.seats_available, Event.starts_at)
    ).first()


def held_by_others(db: Session, event_id: int, user_id: int, now: datetime) -> int:
    return db.scalar(
        select(func.coalesce(func.sum(SeatHold.tickets), 0)).where(
            SeatHold.event_id == event_id, SeatHold.user_id != user_id, SeatHold.expires_at > now
        )
    )


def shortage(seats_available: int, held_others: int) -> HTTPException:
    """The 409 for a request that does not fit, quoting what this caller can actually book."""
    bookable = max(seats_available - held_others, 0)
    if bookable:
        return HTTPException(409, f"Only {bookable} ticket{'s' if bookable != 1 else ''} available.")
    if seats_available:
        return HTTPException(409, "All remaining seats are on hold right now. Try again in a few minutes.")
    return HTTPException(409, "This event is sold out.")


def require_future(starts_at: datetime, now: datetime) -> None:
    if as_utc(starts_at) <= now:
        raise HTTPException(409, "This event has already started.")


@router.post("/events/{event_id}/hold", response_model=HoldView, status_code=201)
def hold(event_id: int, body: Reserve, user: User = Depends(current_user), db: Session = Depends(database)):
    now = utc_now()
    locked = lock_event(db, event_id)
    if locked is None:
        raise HTTPException(404, "Event not found.")
    require_future(locked.starts_at, now)
    others = held_by_others(db, event_id, user.id, now)
    if body.tickets > locked.seats_available - others:
        raise shortage(locked.seats_available, others)
    # One hold per user per event: a new request replaces the old one.
    db.execute(delete(SeatHold).where(SeatHold.event_id == event_id, SeatHold.user_id == user.id))
    row = SeatHold(
        event_id=event_id, user_id=user.id, tickets=body.tickets, kind="checkout",
        expires_at=expiry("checkout", locked.starts_at, now),
    )
    db.add(row)
    db.commit()
    event = db.get(Event, event_id)
    return dict(
        event=event, tickets=row.tickets, kind=row.kind, expires_at=row.expires_at,
        total_price_paise=event.price_paise * row.tickets,
    )


@router.delete("/events/{event_id}/hold", status_code=204)
def release(event_id: int, user: User = Depends(current_user), db: Session = Depends(database)):
    if lock_event(db, event_id) is None:
        raise HTTPException(404, "Event not found.")
    db.execute(delete(SeatHold).where(SeatHold.event_id == event_id, SeatHold.user_id == user.id))
    db.commit()
