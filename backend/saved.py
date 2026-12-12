from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import database
from .events import get_event
from .models import Event, SavedEvent, User
from .schemas import EventView
from .security import current_user, utc_now

router = APIRouter(prefix="/api", tags=["Saved events"])


@router.put("/events/{event_id}/save", status_code=204)
def save(event_id: int, user: User = Depends(current_user), db: Session = Depends(database)):
    get_event(db, event_id)
    key = (user.id, event_id)
    if db.get(SavedEvent, key) is not None:
        return
    db.add(SavedEvent(user_id=user.id, event_id=event_id, saved_at=utc_now()))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        get_event(db, event_id)
        if db.get(SavedEvent, key) is None:
            raise


@router.delete("/events/{event_id}/save", status_code=204)
def unsave(event_id: int, user: User = Depends(current_user), db: Session = Depends(database)):
    get_event(db, event_id)
    db.execute(delete(SavedEvent).where(SavedEvent.user_id == user.id, SavedEvent.event_id == event_id))
    db.commit()


@router.get("/saved/me", response_model=list[EventView])
def saved(user: User = Depends(current_user), db: Session = Depends(database)):
    return db.scalars(
        select(Event)
        .join(SavedEvent)
        .where(SavedEvent.user_id == user.id)
        .order_by(SavedEvent.saved_at.desc(), Event.id.desc())
    ).all()
