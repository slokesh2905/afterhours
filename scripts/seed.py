"""Install the fictional Bengaluru programme. Existing inventory is never overwritten."""
import argparse
from datetime import UTC, datetime, time, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))

# Event code, title, venue, discipline, day offset, local hour, rupees, inventory, art, blurb.
LISTINGS = [
    ("AH-NIGHT", "After Dark", "The Hennur Warehouse", "Music", 0, 20, 999, 180, "hero",
     "A warehouse after sunset. Three Bengaluru selectors take the room from deep house to the last bassline. Doors open at 7 PM."),
    ("AH-FREQ", "Open Air Frequency", "Echo Gardens, Yelahanka", "Music", 1, 17, 799, 120, "music",
     "An outdoor stage, a slow sunset and a bill of independent bands. Come early for the acoustic opening set."),
    ("AH-MIC", "Off the Cuff", "Basement Social, Indiranagar", "Comedy", 2, 19, 399, 48, "comedy",
     "Four local comics trade stories in a basement listening room. A tight evening of new material and crowd work."),
    ("AH-INK", "Print Club", "Studio Nine, Ulsoor", "Art", 3, 11, 650, 24, "art",
     "Pull your own two-colour art print at an open studio session. Paper, ink and materials are included in your ticket."),
    ("AH-FIRE", "Smoke & Salt", "The Yard, Koramangala", "Food", 4, 18, 850, 60, "food",
     "Meet the cooks behind four live-fire kitchens. Your pass includes a tasting from each grill."),
    ("AH-STAGE", "Between the Lines", "East End Playhouse", "Theatre", 6, 19, 450, 66, "theatre",
     "An intimate new play follows two neighbours through a single night in the city. Performed in English."),
    ("AH-COURT", "Full Court Sundays", "Northside Courts, Hebbal", "Sport", 8, 8, 250, 40, "sport",
     "A morning of three-on-three hoops with mixed teams, warm-up drills and a courtside breakfast."),
    ("AH-LATE", "Last Set at The Signal Room", "The Signal Room, Indiranagar", "Music", 9, 21, 599, 0, "music",
     "A late set from three local selectors, from downtempo grooves to house."),
]


def programme(now):
    today = now.astimezone(IST).date()
    first_date = today + timedelta(days=(4 - today.weekday() - 1) % 7 + 1)
    rows = []
    for code, name, venue, category, offset, hour, rupees, seats, image, blurb in LISTINGS:
        starts_at = datetime.combine(first_date + timedelta(days=offset), time(hour), IST)
        rows.append(dict(code=code, name=name, venue=venue, category=category,
                         starts_at=starts_at.astimezone(UTC), price_paise=rupees * 100,
                         seats_available=seats, image_url=f"/images/{image}.jpg", description=blurb))
    return rows


def seed(admin_email=None):
    from getpass import getpass
    from sqlalchemy import select
    from sqlalchemy.orm import Session
    from backend.main import app
    from backend.models import Base, Event, User
    from backend.security import hash_password

    engine = app.state.engine
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        codes = set(db.scalars(select(Event.code)))
        additions = [Event(**row) for row in programme(datetime.now(UTC)) if row["code"] not in codes]
        db.add_all(additions)
        if admin_email:
            email = admin_email.strip().lower()
            if db.scalar(select(User.id).where(User.email == email)):
                raise SystemExit("That email already has an account. Choose a dedicated admin address.")
            password = getpass("Choose an admin password (at least 12 characters): ")
            if len(password) < 12:
                raise SystemExit("Admin password must have at least 12 characters.")
            db.add(User(name="Event desk", email=email, role="admin", password_hash=hash_password(password)))
        db.commit()
        print(f"Added {len(additions)} events.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--admin-email", help="Also create a dedicated administrator. Prompts for a password.")
    seed(parser.parse_args().admin_email)
