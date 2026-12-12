from datetime import UTC, date, datetime, time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import database
from .holds import attach_held, lock_event, settle
from .models import Event
from .schemas import AddSeats, EventCreate, EventPatch, EventView
from .security import administrator, current_user, utc_now

router = APIRouter(prefix="/api", tags=["Events"])
ADMIN = [Depends(administrator)]
SIGNED_IN = [Depends(current_user)]


def date_bound(text: str, end: bool):
    try:
        if len(text) == 10:
            return datetime.combine(date.fromisoformat(text), time.max if end else time.min, tzinfo=UTC)
        stamp = datetime.fromisoformat(text)
        if stamp.tzinfo is not None:
            return stamp.astimezone(UTC)
    except ValueError:
        pass
    raise HTTPException(422, "Use an ISO date or a timestamp with a timezone.")


@router.get("/discover", response_model=list[EventView])
@router.get("/events/search", dependencies=SIGNED_IN, response_model=list[EventView])
@router.get("/events", dependencies=SIGNED_IN, response_model=list[EventView])
def list_events(
    response: Response,
    q: str = "",
    name: str = "",
    venue: str = "",
    category: str = "",
    date_from: str | None = None,
    date_to: str | None = None,
    min_price_paise: int | None = Query(None, ge=0),
    max_price_paise: int | None = Query(None, ge=0),
    sort: Literal["date", "price_asc", "price_desc", "seats_left"] = "date",
    limit: int | None = Query(None, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(database),
):
    query = select(Event).where(Event.starts_at > utc_now())
    if q.strip():
        query = query.where(
            or_(
                *(
                    c.icontains(q.strip(), autoescape=True)
                    for c in (Event.name, Event.venue, Event.category)
                )
            )
        )
    if name:
        query = query.where(Event.name.icontains(name.strip(), autoescape=True))
    if venue:
        query = query.where(Event.venue.icontains(venue.strip(), autoescape=True))
    if category:
        query = query.where(func.lower(Event.category) == category.strip().lower())
    if date_from:
        query = query.where(Event.starts_at >= date_bound(date_from, False))
    if date_to:
        query = query.where(Event.starts_at <= date_bound(date_to, True))
    if min_price_paise is not None:
        query = query.where(Event.price_paise >= min_price_paise)
    if max_price_paise is not None:
        query = query.where(Event.price_paise <= max_price_paise)
    order = {
        "date": (),
        "price_asc": (Event.price_paise.asc(),),
        "price_desc": (Event.price_paise.desc(),),
        "seats_left": (Event.seats_available.asc(),),
    }
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    response.headers["X-Total-Count"] = str(total)
    events = db.scalars(query.order_by(*order[sort], Event.starts_at, Event.id).offset(offset).limit(limit)).all()
    attach_held(db, events, utc_now())
    return events


def get_event(db: Session, event_id: int):
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(404, "Event not found.")
    return event


@router.get("/discover/{event_id}", response_model=EventView)
def discover_detail(event_id: int, db: Session = Depends(database)):
    event = get_event(db, event_id)
    attach_held(db, [event], utc_now())
    return event


def save_event(db: Session, event: Event | None = None):
    try:
        db.flush()  # surface a duplicate code before anything else runs
        if event is not None:
            settle(db, event, utc_now())
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This event code is already in use.") from None


@router.post("/events", status_code=201, response_model=EventView, dependencies=ADMIN)
def create(body: EventCreate, db: Session = Depends(database)):
    event = Event(**body.model_dump())
    db.add(event)
    save_event(db)
    return event


@router.put("/events/{event_id}", response_model=EventView, dependencies=ADMIN)
def edit(event_id: int, body: EventPatch, db: Session = Depends(database)):
    # Lock before reading: this edit may free seats, and holds must be read under the lock.
    if lock_event(db, event_id) is None:
        raise HTTPException(404, "Event not found.")
    event = get_event(db, event_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(event, field, value)
    save_event(db, event)
    attach_held(db, [event], utc_now())
    return event


@router.post("/events/{event_id}/add-seats", response_model=EventView, dependencies=ADMIN)
def add_seats(event_id: int, body: AddSeats, db: Session = Depends(database)):
    event = db.scalar(
        update(Event)
        .where(Event.id == event_id)
        .values(seats_available=Event.seats_available + body.seats)
        .returning(Event)
    )
    if event is None:
        raise HTTPException(404, "Event not found.")
    settle(db, event, utc_now())  # new seats are offered to the waitlist first
    db.commit()
    attach_held(db, [event], utc_now())
    return event


@router.delete("/events/{event_id}", status_code=204, dependencies=ADMIN)
def remove(event_id: int, db: Session = Depends(database)):
    db.delete(get_event(db, event_id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This event has a booking history and cannot be deleted.") from None
