from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session
from test_bookings import cancel, event, inventory, reserve  # noqa: F401
from test_holds import hold

from backend.models import SeatHold, User, WaitlistEntry


def join(client, event, headers, **body):
    return client.post(f"/api/events/{event['id']}/waitlist", headers=headers, json=body or None)


def offers(client):
    """(email, tickets, kind) for every unexpired hold, oldest first."""
    with Session(client.app.state.engine) as db:
        rows = db.execute(
            select(User.email, SeatHold.tickets, SeatHold.kind)
            .join(User, User.id == SeatHold.user_id)
            .where(SeatHold.expires_at > datetime.now(UTC))
            .order_by(SeatHold.id)
        )
        return [tuple(row) for row in rows]


def queue(client):
    with Session(client.app.state.engine) as db:
        return list(db.scalars(
            select(User.email).join(WaitlistEntry, WaitlistEntry.user_id == User.id).order_by(WaitlistEntry.id)
        ))


def expire(client, email=None):
    """Back-date holds (all of them, or one user's) so they count as lapsed."""
    with Session(client.app.state.engine) as db:
        query = update(SeatHold).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        if email:
            query = query.where(SeatHold.user_id == select(User.id).where(User.email == email).scalar_subquery())
        db.execute(query)
        db.commit()


def sold_out_with_queue(client, account, event, waiting=3):
    """A buyer takes all 3 seats, then `waiting` people queue up in order."""
    buyer = account()
    booking = reserve(client, event, buyer, 3).json()
    people = {}
    for i in range(waiting):
        email = f"w{i}@example.com"
        people[email] = account(email)
        assert join(client, event, people[email]).status_code == 201
    return buyer, booking, people


def test_cancel_offers_freed_seats_to_the_queue_in_order(client, account, event):
    buyer, booking, _ = sold_out_with_queue(client, account, event, waiting=4)
    freed = cancel(client, booking, buyer)
    assert freed.status_code == 200
    assert freed.json()["event"]["seats_available"] == 3  # the kata rule still holds
    assert inventory(client) == 3
    assert offers(client) == [("w0@example.com", 1, "offer"), ("w1@example.com", 1, "offer"), ("w2@example.com", 1, "offer")]


def test_offers_are_exclusive_until_they_lapse(client, account, event):
    buyer, booking, _ = sold_out_with_queue(client, account, event)
    cancel(client, booking, buyer)
    public = account("public@example.com")
    blocked = reserve(client, event, public)
    assert blocked.status_code == 409 and "on hold" in blocked.json()["detail"]
    expire(client)
    assert reserve(client, event, public, 3).status_code == 201
    assert queue(client) == []  # everyone whose offer lapsed has left the queue


def test_a_lapsed_offer_passes_on_and_drops_the_user(client, account, event):
    buyer, booking, _ = sold_out_with_queue(client, account, event, waiting=4)
    cancel(client, booking, buyer)
    expire(client, "w0@example.com")
    assert reserve(client, event, account("public@example.com")).status_code == 409
    assert [email for email, *_ in offers(client)] == ["w1@example.com", "w2@example.com", "w3@example.com"]
    assert queue(client) == ["w1@example.com", "w2@example.com", "w3@example.com"]


def test_adding_seats_offers_them_to_the_queue(client, account, admin, event):
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 0})
    attendee = account()
    assert join(client, event, attendee).status_code == 201
    client.post(f"/api/events/{event['id']}/add-seats", headers=admin, json={"seats": 2})
    assert offers(client) == [("guest@example.com", 1, "offer")]


def test_admin_edit_of_seats_offers_them_to_the_queue(client, account, admin, event):
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 0})
    assert join(client, event, account()).status_code == 201
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 2})
    assert offers(client) == [("guest@example.com", 1, "offer")]


def test_the_offer_holder_books_and_leaves_the_queue(client, account, event):
    buyer, booking, people = sold_out_with_queue(client, account, event)
    cancel(client, booking, buyer)
    assert reserve(client, event, people["w0@example.com"]).status_code == 201
    assert queue(client) == ["w1@example.com", "w2@example.com"]
    assert [email for email, *_ in offers(client)] == ["w1@example.com", "w2@example.com"]


def test_checking_out_with_an_offer_returns_the_offer_unchanged(client, account, event):
    buyer, booking, people = sold_out_with_queue(client, account, event, waiting=1)
    cancel(client, booking, buyer)
    again = hold(client, event, people["w0@example.com"], 1)
    assert again.status_code == 200
    body = again.json()
    assert body["kind"] == "offer"
    remaining = datetime.fromisoformat(body["expires_at"]) - datetime.now(UTC)
    assert timedelta(seconds=590) < remaining <= timedelta(seconds=600)
    assert [kind for *_, kind in offers(client)] == ["offer"]


def test_no_offers_are_made_once_the_event_has_started(client, account, admin, event):
    # Regression guard: freed seats for a started event are worth nothing to the queue.
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 0})
    assert join(client, event, account()).status_code == 201
    past = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    client.put(f"/api/events/{event['id']}", headers=admin, json={"starts_at": past})
    client.post(f"/api/events/{event['id']}/add-seats", headers=admin, json={"seats": 2})
    assert offers(client) == []


def test_offers_are_sized_by_what_each_person_wants_and_the_last_may_be_partial(client, account, event):
    buyer = account()
    booking = reserve(client, event, buyer, 3).json()
    for email, wanted in (("w0@example.com", 2), ("w1@example.com", 2)):
        assert join(client, event, account(email), tickets=wanted).status_code == 201
    cancel(client, booking, buyer)
    assert offers(client) == [("w0@example.com", 2, "offer"), ("w1@example.com", 1, "offer")]
