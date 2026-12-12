from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from .database import database
from .events import get_event
from .models import Event, User, WaitlistEntry
from .schemas import EventView, as_utc
from .security import current_user, utc_now

router = APIRouter(prefix="/api", tags=["Waitlist"])


class WaitlistView(BaseModel):
    event: EventView
    position: int
    waiting: bool
    seats_back: bool


@router.post("/events/{event_id}/waitlist", status_code=201)
def join(event_id: int, user: User = Depends(current_user), db: Session = Depends(database)):
    # Acquire the same event write lock used by booking and inventory updates.
    event = db.scalar(update(Event).where(Event.id == event_id)
                      .values(seats_available=Event.seats_available).returning(Event))
    if event is None:
        raise HTTPException(404, "Event not found.")
    if as_utc(event.starts_at) <= utc_now():
        raise HTTPException(409, "This event has already started.")
    if event.seats_available:
        raise HTTPException(409, "Tickets are still available.")
    if db.scalar(select(WaitlistEntry.id).where(
        WaitlistEntry.event_id == event_id, WaitlistEntry.user_id == user.id
    )) is not None:
        raise HTTPException(409, "You are already on the waitlist.")
    db.add(WaitlistEntry(event_id=event_id, user_id=user.id))
    db.commit()


@router.delete("/events/{event_id}/waitlist", status_code=204)
def leave(event_id: int, user: User = Depends(current_user), db: Session = Depends(database)):
    get_event(db, event_id)
    db.execute(delete(WaitlistEntry).where(
        WaitlistEntry.event_id == event_id, WaitlistEntry.user_id == user.id
    ))
    db.commit()


@router.get("/waitlist/me", response_model=list[WaitlistView])
def mine(user: User = Depends(current_user), db: Session = Depends(database)):
    ranked = select(
        WaitlistEntry.id, WaitlistEntry.event_id, WaitlistEntry.user_id,
        func.row_number().over(partition_by=WaitlistEntry.event_id, order_by=WaitlistEntry.id).label("position"),
    ).subquery()
    rows = db.execute(
        select(Event, ranked.c.position).join(ranked, ranked.c.event_id == Event.id)
        .where(ranked.c.user_id == user.id).order_by(ranked.c.id.desc())
    )
    now = utc_now()
    return [
        dict(event=event, position=position,
             waiting=as_utc(event.starts_at) > now and event.seats_available == 0,
             seats_back=as_utc(event.starts_at) > now and event.seats_available > 0)
        for event, position in rows
    ]
