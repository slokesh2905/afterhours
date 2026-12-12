"""Seat holds: exclusive, expiring reservations that sit between "browsing" and "booked".

Seats the public can book = ``seats_available`` minus every unexpired hold. Holds never
change ``seats_available``; only a confirmed booking does. Every inventory write must
call ``lock_event`` first and read holds only afterwards, so the held total it sees is
the one it is allowed to act on (SQLite only opens a transaction on the first write).
"""

import os
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from .database import database
from .models import Event, SeatHold, User, WaitlistEntry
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


def settle(db: Session, event, now: datetime) -> None:
    """Bring an event's holds and waitlist up to date. Call after ``lock_event``.

    ``event`` is anything with ``id``, ``seats_available`` and ``starts_at`` (the locked row
    or the Event itself). Expired holds are deleted, people whose offer lapsed leave the
    queue, and any seats nobody holds are offered to the queue in order.
    """
    lapsed = select(SeatHold.user_id).where(
        SeatHold.event_id == event.id, SeatHold.kind == "offer", SeatHold.expires_at <= now
    )
    db.execute(delete(WaitlistEntry).where(
        WaitlistEntry.event_id == event.id, WaitlistEntry.user_id.in_(lapsed)
    ))
    db.execute(delete(SeatHold).where(SeatHold.event_id == event.id, SeatHold.expires_at <= now))
    if as_utc(event.starts_at) <= now:
        return
    held = db.scalar(select(func.coalesce(func.sum(SeatHold.tickets), 0)).where(SeatHold.event_id == event.id))
    free = event.seats_available - held
    if free <= 0:
        return
    holders = select(SeatHold.user_id).where(SeatHold.event_id == event.id)
    waiting = db.scalars(
        select(WaitlistEntry)
        .where(WaitlistEntry.event_id == event.id, WaitlistEntry.user_id.not_in(holders))
        .order_by(WaitlistEntry.id)
    ).all()
    for entry in waiting:
        tickets = min(entry.tickets, free)
        db.add(SeatHold(
            event_id=event.id, user_id=entry.user_id, tickets=tickets, kind="offer",
            expires_at=expiry("offer", event.starts_at, now),
        ))
        free -= tickets
        if free == 0:
            break


def held_totals(db: Session, event_ids, now: datetime) -> dict[int, int]:
    rows = db.execute(
        select(SeatHold.event_id, func.sum(SeatHold.tickets))
        .where(SeatHold.event_id.in_(list(event_ids)), SeatHold.expires_at > now)
        .group_by(SeatHold.event_id)
    )
    return {event_id: int(total) for event_id, total in rows}


def attach_held(db: Session, events, now: datetime) -> None:
    """Set ``seats_held`` on each event so EventView can report it (one query for the lot)."""
    events = list(events)
    totals = held_totals(db, [event.id for event in events], now)
    for event in events:
        event.seats_held = totals.get(event.id, 0)


def settle_events(db: Session, event_ids, now: datetime) -> None:
    """Settle several events, one transaction each.

    Always in ascending id order and committing after each one, so two requests that touch
    the same events can never wait on each other's locks in opposite order.
    """
    for event_id in sorted(set(event_ids)):
        locked = lock_event(db, event_id)
        if locked is not None:
            settle(db, locked, now)
        db.commit()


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


def hold_view(db: Session, event: Event, row: SeatHold, now: datetime) -> dict:
    attach_held(db, [event], now)
    return dict(
        event=event, tickets=row.tickets, kind=row.kind, expires_at=row.expires_at,
        total_price_paise=event.price_paise * row.tickets,
    )


@router.post("/events/{event_id}/hold", response_model=HoldView, status_code=201)
def hold(
    event_id: int, body: Reserve, response: Response,
    user: User = Depends(current_user), db: Session = Depends(database),
):
    now = utc_now()
    locked = lock_event(db, event_id)
    if locked is None:
        raise HTTPException(404, "Event not found.")
    require_future(locked.starts_at, now)
    settle(db, locked, now)
    offer = db.scalar(select(SeatHold).where(
        SeatHold.event_id == event_id, SeatHold.user_id == user.id, SeatHold.kind == "offer"
    ))
    if offer is not None:
        # An offer is already a hold with its own clock; checking out simply uses it.
        db.commit()
        response.status_code = 200
        return hold_view(db, db.get(Event, event_id), offer, now)
    others = held_by_others(db, event_id, user.id, now)
    if body.tickets > locked.seats_available - others:
        db.commit()  # keep what settle just did even though we refuse
        raise shortage(locked.seats_available, others)
    # One hold per user per event: a new request replaces the old one.
    db.execute(delete(SeatHold).where(SeatHold.event_id == event_id, SeatHold.user_id == user.id))
    row = SeatHold(
        event_id=event_id, user_id=user.id, tickets=body.tickets, kind="checkout",
        expires_at=expiry("checkout", locked.starts_at, now),
    )
    db.add(row)
    db.commit()
    return hold_view(db, db.get(Event, event_id), row, now)


@router.delete("/events/{event_id}/hold", status_code=204)
def release(event_id: int, user: User = Depends(current_user), db: Session = Depends(database)):
    locked = lock_event(db, event_id)
    if locked is None:
        raise HTTPException(404, "Event not found.")
    db.execute(delete(SeatHold).where(SeatHold.event_id == event_id, SeatHold.user_id == user.id))
    settle(db, locked, utc_now())  # released seats go to the queue before the public
    db.commit()


@router.get("/holds/me", response_model=list[HoldView])
def mine(user: User = Depends(current_user), db: Session = Depends(database)):
    now = utc_now()
    # Reading settles first, so a lapsed offer is passed on rather than shown.
    settle_events(db, db.scalars(select(SeatHold.event_id).where(SeatHold.user_id == user.id)).all(), now)
    rows = db.execute(
        select(SeatHold, Event).join(Event, Event.id == SeatHold.event_id)
        .where(SeatHold.user_id == user.id, SeatHold.expires_at > now)
        .order_by(SeatHold.expires_at, SeatHold.id)
    ).all()
    return [hold_view(db, event, row, now) for row, event in rows]
