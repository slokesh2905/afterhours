from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .database import database
from .events import ADMIN
from .models import Booking, Event, WaitlistEntry
from .schemas import EventView

router = APIRouter(prefix="/api/admin", tags=["Sales"])


class SalesTotals(BaseModel):
    tickets_sold: int
    bookings: int
    cancelled_bookings: int
    revenue_paise: int
    waitlist_count: int
    seats_available: int
    fill_rate: float


class EventSales(SalesTotals):
    event: EventView


class SalesReport(BaseModel):
    totals: SalesTotals
    events: list[EventSales]


def fill_rate(sold: int, available: int):
    return sold / (sold + available) if sold + available else 0


@router.get("/sales", response_model=SalesReport, dependencies=ADMIN)
def sales(db: Session = Depends(database)):
    confirmed = Booking.status == "confirmed"
    booking_stats = select(
        Booking.event_id,
        func.sum(Booking.tickets).filter(confirmed).label("tickets_sold"),
        func.count().filter(confirmed).label("bookings"),
        func.count().filter(Booking.status == "cancelled").label("cancelled_bookings"),
        func.sum(Booking.total_price_paise).filter(confirmed).label("revenue_paise"),
    ).group_by(Booking.event_id).subquery()
    waitlist_stats = select(
        WaitlistEntry.event_id, func.count().label("waitlist_count")
    ).group_by(WaitlistEntry.event_id).subquery()
    fields = {
        name: func.coalesce(getattr(booking_stats.c, name), 0).label(name)
        for name in ("tickets_sold", "bookings", "cancelled_bookings", "revenue_paise")
    }
    fields["waitlist_count"] = func.coalesce(waitlist_stats.c.waitlist_count, 0).label("waitlist_count")
    fields["seats_available"] = Event.seats_available
    rows = db.execute(
        select(Event, *fields.values())
        .outerjoin(booking_stats, booking_stats.c.event_id == Event.id)
        .outerjoin(waitlist_stats, waitlist_stats.c.event_id == Event.id)
        .order_by(Event.starts_at, Event.id)
    ).mappings()
    totals = dict.fromkeys(fields, 0)
    events = []
    for row in rows:
        values = {name: int(row[name]) for name in fields}
        for name, value in values.items():
            totals[name] += value
        events.append(EventSales(
            event=EventView.model_validate(row[Event]), **values,
            fill_rate=fill_rate(values["tickets_sold"], values["seats_available"]),
        ))
    return SalesReport(
        events=events,
        totals=SalesTotals(**totals, fill_rate=fill_rate(totals["tickets_sold"], totals["seats_available"])),
    )
