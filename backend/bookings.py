from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session, joinedload

from .database import database
from .events import get_event
from .models import Booking, Event, User, WaitlistEntry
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
    # The inventory check and decrement are one statement, even with multiple API workers.
    event = db.scalar(
        update(Event)
        .where(Event.id == event_id, Event.seats_available >= body.tickets, Event.starts_at > utc_now())
        .values(seats_available=Event.seats_available - body.tickets)
        .returning(Event)
    )
    if event is None:
        existing = get_event(db, event_id)
        require_future_event(existing)
        seats = existing.seats_available
        detail = (
            "This event is sold out."
            if seats == 0
            else f"Only {seats} ticket{'s' if seats != 1 else ''} available."
        )
        raise HTTPException(409, detail)
    booked_at = require_future_event(event)
    booking = Booking(
        user_id=user.id,
        event=event,
        tickets=body.tickets,
        unit_price_paise=event.price_paise,
        total_price_paise=event.price_paise * body.tickets,
        booked_at=booked_at,
    )
    db.add(booking)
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
    booking.event = event
    db.commit()
    return booking
