from datetime import UTC, datetime, timedelta

from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session
from test_bookings import cancel, compete, event, reserve  # noqa: F401
from test_holds import hold
from test_offers import expire, offers, sold_out_with_queue

from backend.database import ensure_columns
from backend.models import WaitlistEntry


def entry_path(event):
    return f"/api/events/{event['id']}/waitlist"


def test_waitlist_requires_a_future_sold_out_event(client, account, admin, event):
    attendee = account()
    path = entry_path(event)
    assert client.post(path).status_code == 401
    assert client.delete(path).status_code == 401
    assert client.get("/api/waitlist/me").status_code == 401
    assert client.post("/api/events/999/waitlist", headers=attendee).status_code == 404
    available = client.post(path, headers=attendee)
    assert available.status_code == 409 and "still available" in available.json()["detail"]
    past = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    client.put(f"/api/events/{event['id']}", headers=admin, json={"starts_at": past, "seats_available": 0})
    started = client.post(path, headers=attendee)
    assert started.status_code == 409 and "already started" in started.json()["detail"]


def test_positions_then_cancel_returns_inventory_and_offers_each_person_their_seats(client, account, event):
    buyer = account()
    booking = reserve(client, event, buyer, 3).json()
    people = [account(f"guest{i}@example.com") for i in range(3)]
    path = entry_path(event)
    for position, person in enumerate(people, 1):
        assert client.post(path, headers=person).status_code == 201
        duplicate = client.post(path, headers=person)
        assert duplicate.status_code == 409 and "already on the waitlist" in duplicate.json()["detail"]
        [entry] = client.get("/api/waitlist/me", headers=person).json()
        assert (entry["position"], entry["waiting"], entry["seats_back"]) == (position, True, False)
        assert (entry["tickets"], entry["offer"]) == (1, None)
        assert entry["event"]["id"] == event["id"]
    assert cancel(client, booking, buyer).json()["event"]["seats_available"] == 3
    for person in people:
        [entry] = client.get("/api/waitlist/me", headers=person).json()
        assert (entry["waiting"], entry["seats_back"], entry["event"]["seats_available"]) == (False, True, 3)
        assert entry["offer"]["tickets"] == 1
        assert timedelta(seconds=590) < datetime.fromisoformat(entry["offer"]["expires_at"]) - datetime.now(UTC) <= timedelta(seconds=600)
        assert client.get("/api/bookings/me", headers=person).json() == []  # an offer is not a booking
    assert client.delete(path, headers=people[0]).status_code == 204
    assert client.delete(path, headers=people[0]).status_code == 204
    assert client.get("/api/waitlist/me", headers=people[1]).json()[0]["position"] == 1


def test_adding_seats_updates_status_and_booking_clears_entry(client, account, admin, event):
    attendee = account()
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 0})
    assert client.post(entry_path(event), headers=attendee).status_code == 201
    client.post(f"/api/events/{event['id']}/add-seats", headers=admin, json={"seats": 2})
    assert client.get("/api/waitlist/me", headers=attendee).json()[0]["seats_back"] is True
    assert reserve(client, event, attendee, 2).status_code == 201
    assert client.get("/api/waitlist/me", headers=attendee).json() == []


def test_deleting_event_cascades_waitlist(client, account, admin, event):
    attendee = account()
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 0})
    assert client.post(entry_path(event), headers=attendee).status_code == 201
    assert client.delete(f"/api/events/{event['id']}", headers=admin).status_code == 204
    assert client.get("/api/waitlist/me", headers=attendee).json() == []


def stored_tickets(client):
    with Session(client.app.state.engine) as db:
        return list(db.scalars(select(WaitlistEntry.tickets).order_by(WaitlistEntry.id)))


def test_joining_records_how_many_tickets_you_want_defaulting_to_one(client, account, admin, event):
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 0})
    path = entry_path(event)
    assert client.post(path, headers=account("a@example.com"), json={"tickets": 2}).status_code == 201
    assert client.post(path, headers=account("b@example.com")).status_code == 201
    assert client.post(path, headers=account("c@example.com"), json={}).status_code == 201
    assert stored_tickets(client) == [2, 1, 1]
    newcomer = account("d@example.com")
    for bad in ({"tickets": 0}, {"tickets": "2"}, {"tickets": 1.5}, {"seats": 2}):
        assert client.post(path, headers=newcomer, json=bad).status_code == 422


def test_waitlist_is_open_when_every_remaining_seat_is_held(client, account, event):
    holder, waiting = account(), account("wait@example.com")
    assert hold(client, event, holder, 3).status_code == 201
    assert client.post(entry_path(event), headers=waiting).status_code == 201


def test_waitlist_is_closed_while_any_seat_is_bookable(client, account, event):
    assert hold(client, event, account(), 2).status_code == 201
    refused = client.post(entry_path(event), headers=account("wait@example.com"))
    assert refused.status_code == 409 and "still available" in refused.json()["detail"]


def test_old_waitlist_table_gains_a_tickets_column_exactly_once(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with engine.begin() as connection:
        connection.execute(text("CREATE TABLE waitlist_entries (id INTEGER PRIMARY KEY, user_id INTEGER, event_id INTEGER)"))
        connection.execute(text("INSERT INTO waitlist_entries (user_id, event_id) VALUES (1, 1)"))
    ensure_columns(engine)
    ensure_columns(engine)  # safe to run on every startup
    with engine.connect() as connection:
        assert connection.execute(text("SELECT tickets FROM waitlist_entries")).scalars().all() == [1]


def test_reading_the_waitlist_passes_a_lapsed_offer_to_the_next_person(client, account, event):
    buyer, booking, people = sold_out_with_queue(client, account, event, waiting=4)
    cancel(client, booking, buyer)
    expire(client, "w0@example.com")
    assert client.get("/api/waitlist/me", headers=people["w1@example.com"]).status_code == 200
    assert client.get("/api/waitlist/me", headers=people["w0@example.com"]).json() == []
    assert [email for email, *_ in offers(client)] == ["w1@example.com", "w2@example.com", "w3@example.com"]


def test_leaving_the_waitlist_releases_your_offer_to_the_next_person(client, account, event):
    buyer, booking, people = sold_out_with_queue(client, account, event, waiting=4)
    cancel(client, booking, buyer)
    assert client.delete(entry_path(event), headers=people["w0@example.com"]).status_code == 204
    assert [email for email, *_ in offers(client)] == ["w1@example.com", "w2@example.com", "w3@example.com"]


def test_simultaneous_waitlist_joins_from_same_user_create_one_entry(client, account, admin, event):
    attendee = account()
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 0})
    path = entry_path(event)
    assert compete(
        lambda: client.post(path, headers=attendee),
        lambda: client.post(path, headers=attendee),
    ) == [201, 409]
    assert len(client.get("/api/waitlist/me", headers=attendee).json()) == 1
