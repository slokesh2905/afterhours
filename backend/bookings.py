from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session, joinedload

from .database import database
from .holds import held_by_others, lock_event, require_future, settle, shortage
from .models import Booking, Event, SeatHold, User, WaitlistEntry
from .schemas import BookingView, Reserve, as_utc
from .security import current_user, utc_now

router = APIRouter(prefix="/api", tags=["Bookings"])


def require_future_event(event: Event):
    # Check after acquiring the write lock too: a queued request may cross showtime.
    now = utc_now()
    if as_utc(event.starts_at) <= now:
        raise HTTPException(409, "This event has already started.")
    return now


@router.post("/events/{event_id}/book", response_model=BookingView, status_code=201)
def book(
    event_id: int, body: Reserve, user: User = Depends(current_user), db: Session = Depends(database)
):
    # Lock first, read holds second. The guarded UPDATE still checks and decrements in one
    # statement, so the database remains the final word on overselling.
    now = utc_now()
    locked = lock_event(db, event_id)
    if locked is None:
        raise HTTPException(404, "Event not found.")
    require_future(locked.starts_at, now)
    settle(db, locked, now)
    others = held_by_others(db, event_id, user.id, now)
    event = db.scalar(
        update(Event)
        .where(Event.id == event_id, Event.seats_available >= body.tickets + others, Event.starts_at > now)
        .values(seats_available=Event.seats_available - body.tickets)
        .returning(Event)
    )
    if event is None:
        db.commit()  # keep what settle just did (lapsed holds, new offers) even though we refuse
        raise shortage(locked.seats_available, others)
    booking = Booking(
        user_id=user.id,
        event=event,
        tickets=body.tickets,
        unit_price_paise=event.price_paise,
        total_price_paise=event.price_paise * body.tickets,
        booked_at=now,
    )
    db.add(booking)
    # The buyer's own hold (or offer) is spent by this booking, and so is their queue place.
    db.execute(delete(SeatHold).where(SeatHold.event_id == event.id, SeatHold.user_id == user.id))
    db.execute(delete(WaitlistEntry).where(
        WaitlistEntry.event_id == event.id, WaitlistEntry.user_id == user.id
    ))
    db.commit()
    return booking


@router.get("/bookings/me", response_model=list[BookingView])
def history(user: User = Depends(current_user), db: Session = Depends(database)):
    return db.scalars(
        select(Booking)
        .options(joinedload(Booking.event))
        .where(Booking.user_id == user.id)
        .order_by(Booking.booked_at.desc(), Booking.id.desc())
    ).all()


@router.post("/bookings/{booking_id}/cancel", response_model=BookingView)
def cancel(booking_id: int, user: User = Depends(current_user), db: Session = Depends(database)):
    # Only the winner of the status transition may restore seats. Both writes commit together.
    booking = db.scalar(
        update(Booking)
        .where(Booking.id == booking_id, Booking.user_id == user.id, Booking.status == "confirmed")
        .values(status="cancelled")
        .returning(Booking)
    )
    if booking is None:
        existing = db.get(Booking, booking_id)
        if existing is None:
            raise HTTPException(404, "Booking not found.")
        if existing.user_id != user.id:
            raise HTTPException(403, "Only the owner can cancel this booking.")
        raise HTTPException(409, "This booking has already been cancelled.")
    event = db.scalar(
        update(Event)
        .where(Event.id == booking.event_id)
        .values(seats_available=Event.seats_available + booking.tickets)
        .returning(Event)
    )
    require_future_event(event)
    settle(db, event, utc_now())  # freed seats are offered to the waitlist before the public
    booking.event = event
    db.commit()
    return booking
