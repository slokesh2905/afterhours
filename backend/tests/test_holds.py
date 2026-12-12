from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session
from test_bookings import compete, event, inventory, reserve  # noqa: F401

from backend.models import SeatHold


def hold(client, event, headers, tickets=1):
    return client.post(f"/api/events/{event['id']}/hold", headers=headers, json={"tickets": tickets})


def release(client, event, headers):
    return client.delete(f"/api/events/{event['id']}/hold", headers=headers)


def expire_holds(client):
    """Simulate time passing by back-dating every hold; no sleeping or clock patching."""
    with Session(client.app.state.engine) as db:
        db.execute(update(SeatHold).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
        db.commit()


def hold_count(client):
    with Session(client.app.state.engine) as db:
        return db.scalar(select(func.count()).select_from(SeatHold))


def test_hold_requires_sign_in_a_known_event_and_valid_tickets(client, account, event):
    buyer = account()
    assert client.post(f"/api/events/{event['id']}/hold", json={"tickets": 1}).status_code == 401
    assert client.delete(f"/api/events/{event['id']}/hold").status_code == 401
    assert hold(client, {"id": 999}, buyer).status_code == 404
    assert release(client, {"id": 999}, buyer).status_code == 404
    assert hold(client, event, buyer, 0).status_code == 422
    assert hold(client, event, buyer, 4).status_code == 409
    assert hold_count(client) == 0


def test_hold_returns_a_countdown_and_priced_total(client, account, event):
    receipt = hold(client, event, account(), 2)
    assert receipt.status_code == 201
    body = receipt.json()
    assert (body["tickets"], body["kind"], body["total_price_paise"]) == (2, "checkout", 100000)
    assert body["event"]["id"] == event["id"]
    remaining = datetime.fromisoformat(body["expires_at"]) - datetime.now(UTC)
    assert timedelta(seconds=290) < remaining <= timedelta(seconds=300)
    assert inventory(client) == 3  # holding does not sell seats


def test_hold_blocks_other_buyers_but_not_its_owner(client, account, event):
    owner, other = account(), account("other@example.com")
    assert hold(client, event, owner, 2).status_code == 201
    short = reserve(client, event, other, 2)
    assert short.status_code == 409 and "Only 1 ticket available" in short.json()["detail"]
    assert hold(client, event, other, 2).status_code == 409
    assert reserve(client, event, other, 1).status_code == 201
    assert reserve(client, event, owner, 2).status_code == 201
    assert inventory(client) == 0


def test_409_quotes_what_the_caller_can_book(client, account, event):
    assert hold(client, event, account(), 3).status_code == 201
    blocked = reserve(client, event, account("other@example.com"))
    assert blocked.status_code == 409
    detail = blocked.json()["detail"]
    assert "on hold" in detail and "Only 3" not in detail and "sold out" not in detail


def test_hold_release_and_replacement(client, account, event):
    owner, other = account(), account("other@example.com")
    assert hold(client, event, owner, 1).status_code == 201
    assert hold(client, event, owner, 2).status_code == 201  # replaces, not stacks
    assert hold_count(client) == 1
    assert reserve(client, event, other, 2).status_code == 409
    assert release(client, event, owner).status_code == 204
    assert release(client, event, owner).status_code == 204  # idempotent
    assert hold_count(client) == 0
    assert reserve(client, event, other, 3).status_code == 201


def test_expired_hold_frees_its_seats(client, account, event):
    assert hold(client, event, account(), 3).status_code == 201
    expire_holds(client)
    assert reserve(client, event, account("other@example.com"), 3).status_code == 201


def test_hold_is_capped_at_event_start(client, account, admin, event):
    soon = datetime.now(UTC) + timedelta(minutes=2)
    client.put(f"/api/events/{event['id']}", headers=admin, json={"starts_at": soon.isoformat()})
    body = hold(client, event, account()).json()
    assert datetime.fromisoformat(body["expires_at"]) <= soon


def test_two_holds_for_the_last_seat_give_201_and_409(client, account, admin, event):
    first, second = account(), account("other@example.com")
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 1})
    assert compete(lambda: hold(client, event, first), lambda: hold(client, event, second)) == [201, 409]
    assert hold_count(client) == 1


def test_book_consumes_the_buyers_own_hold(client, account, event):
    owner, other = account(), account("other@example.com")
    assert hold(client, event, owner, 2).status_code == 201
    assert reserve(client, event, owner, 2).status_code == 201
    assert hold_count(client) == 0
    assert reserve(client, event, other, 1).status_code == 201


def test_book_without_a_hold_still_works_around_other_holds(client, account, event):
    assert hold(client, event, account(), 1).status_code == 201
    assert reserve(client, event, account("other@example.com"), 2).status_code == 201


def test_event_views_report_how_many_seats_are_held(client, account, event):
    assert hold(client, event, account(), 2).status_code == 201
    [listed] = client.get("/api/discover").json()
    assert (listed["seats_available"], listed["seats_held"]) == (3, 2)
    assert client.get(f"/api/discover/{event['id']}").json()["seats_held"] == 2
    expire_holds(client)
    assert client.get(f"/api/discover/{event['id']}").json()["seats_held"] == 0


def test_holds_me_lists_only_active_holds(client, account, event):
    owner = account()
    assert client.get("/api/holds/me").status_code == 401
    assert client.get("/api/holds/me", headers=owner).json() == []
    hold(client, event, owner, 2)
    [mine] = client.get("/api/holds/me", headers=owner).json()
    assert (mine["event"]["id"], mine["tickets"], mine["kind"], mine["total_price_paise"]) == (event["id"], 2, "checkout", 100000)
    assert client.get("/api/holds/me", headers=account("other@example.com")).json() == []
    expire_holds(client)
    assert client.get("/api/holds/me", headers=owner).json() == []
