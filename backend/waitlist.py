from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .database import database
from .holds import held_by_others, held_totals, lock_event, settle, settle_events
from .models import Event, SeatHold, User, WaitlistEntry
from .schemas import EventView, UtcOutput, WaitlistJoin, as_utc
from .security import current_user, utc_now

router = APIRouter(prefix="/api", tags=["Waitlist"])


class OfferView(BaseModel):
    tickets: int
    expires_at: UtcOutput


class WaitlistView(BaseModel):
    event: EventView
    position: int
    tickets: int
    offer: OfferView | None
    waiting: bool
    seats_back: bool


@router.post("/events/{event_id}/waitlist", status_code=201)
def join(
    event_id: int, body: WaitlistJoin | None = None,
    user: User = Depends(current_user), db: Session = Depends(database),
):
    now = utc_now()
    locked = lock_event(db, event_id)
    if locked is None:
        raise HTTPException(404, "Event not found.")
    if as_utc(locked.starts_at) <= now:
        raise HTTPException(409, "This event has already started.")
    settle(db, locked, now)
    # The queue opens only when nothing is bookable: sold out, or every remaining seat is held.
    if locked.seats_available - held_by_others(db, event_id, user.id, now) > 0:
        db.commit()  # keep what settle did even though we refuse
        raise HTTPException(409, "Tickets are still available.")
    if db.scalar(select(WaitlistEntry.id).where(
        WaitlistEntry.event_id == event_id, WaitlistEntry.user_id == user.id
    )) is not None:
        db.commit()  # keep what settle did even though we refuse
        raise HTTPException(409, "You are already on the waitlist.")
    db.add(WaitlistEntry(event_id=event_id, user_id=user.id, tickets=(body or WaitlistJoin()).tickets))
    db.commit()


@router.delete("/events/{event_id}/waitlist", status_code=204)
def leave(event_id: int, user: User = Depends(current_user), db: Session = Depends(database)):
    locked = lock_event(db, event_id)
    if locked is None:
        raise HTTPException(404, "Event not found.")
    db.execute(delete(WaitlistEntry).where(
        WaitlistEntry.event_id == event_id, WaitlistEntry.user_id == user.id
    ))
    # An unused offer goes back to the queue with the person who declined it.
    db.execute(delete(SeatHold).where(
        SeatHold.event_id == event_id, SeatHold.user_id == user.id, SeatHold.kind == "offer"
    ))
    settle(db, locked, utc_now())
    db.commit()


@router.get("/waitlist/me", response_model=list[WaitlistView])
def mine(user: User = Depends(current_user), db: Session = Depends(database)):
    now = utc_now()
    # Reading settles first, so a lapsed offer is passed on rather than shown.
    queued = db.scalars(select(WaitlistEntry.event_id).where(WaitlistEntry.user_id == user.id)).all()
    settle_events(db, queued, now)
    ranked = select(
        WaitlistEntry.id, WaitlistEntry.event_id, WaitlistEntry.user_id, WaitlistEntry.tickets,
        func.row_number().over(partition_by=WaitlistEntry.event_id, order_by=WaitlistEntry.id).label("position"),
    ).subquery()
    rows = db.execute(
        select(Event, ranked.c.position, ranked.c.tickets).join(ranked, ranked.c.event_id == Event.id)
        .where(ranked.c.user_id == user.id).order_by(ranked.c.id.desc())
    ).all()
    event_ids = [event.id for event, *_ in rows]
    totals = held_totals(db, event_ids, now)
    own = {hold.event_id: hold for hold in db.scalars(select(SeatHold).where(
        SeatHold.user_id == user.id, SeatHold.event_id.in_(event_ids), SeatHold.expires_at > now
    ))}
    result = []
    for event, position, tickets in rows:
        mine_held = own[event.id].tickets if event.id in own else 0
        # Your own hold or offer never blocks you, so it does not count against what you can book.
        bookable = event.seats_available - (totals.get(event.id, 0) - mine_held)
        upcoming = as_utc(event.starts_at) > now
        event.seats_held = totals.get(event.id, 0)
        offer = own.get(event.id)
        result.append(dict(
            event=event, position=position, tickets=tickets,
            offer=offer if offer is not None and offer.kind == "offer" else None,
            waiting=upcoming and bookable <= 0, seats_back=upcoming and bookable > 0,
        ))
    return result
