from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier

import pytest


@pytest.fixture
def event(client, admin, event_data):
    response = client.post("/api/events", headers=admin, json=event_data)
    response.raise_for_status()
    return response.json()


def reserve(client, event, headers, tickets=1):
    return client.post(f"/api/events/{event['id']}/book", headers=headers, json={"tickets": tickets})


def cancel(client, booking, headers):
    return client.post(f"/api/bookings/{booking['id']}/cancel", headers=headers)


def inventory(client):
    return client.get("/api/discover").json()[0]["seats_available"]


def test_booking_records_price_at_purchase_and_user_history(client, account, admin, event):
    buyer = account()
    receipt = reserve(client, event, buyer, 2)
    assert receipt.status_code == 201
    booking = receipt.json()
    assert booking["event"]["id"] == event["id"]
    assert booking["unit_price_paise"] == 50000
    assert booking["total_price_paise"] == 100000
    assert booking["tickets"] == 2
    assert booking["status"] == "confirmed"
    assert datetime.fromisoformat(booking["booked_at"]).tzinfo is not None
    assert inventory(client) == 1
    client.put(f"/api/events/{event['id']}", headers=admin, json={"price_paise": 90000})
    mine = client.get("/api/bookings/me", headers=buyer).json()
    assert [(b["id"], b["unit_price_paise"], b["total_price_paise"]) for b in mine] == [
        (booking["id"], 50000, 100000)
    ]
    assert client.get("/api/bookings/me", headers=account("other@example.com")).json() == []
    assert client.delete(f"/api/events/{event['id']}", headers=admin).status_code == 409


@pytest.mark.parametrize(
    "tickets,status", [(0, 422), (-1, 422), (0.5, 422), ("1", 422), (True, 422), (4, 409)]
)
def test_invalid_booking_has_no_side_effects(client, account, event, tickets, status):
    buyer = account()
    assert reserve(client, event, buyer, tickets).status_code == status
    assert inventory(client) == 3
    assert client.get("/api/bookings/me", headers=buyer).json() == []


def test_only_owner_can_cancel_and_reservation_is_returned_once(client, account, event):
    buyer = account()
    booking = reserve(client, event, buyer, 2).json()
    assert cancel(client, booking, account("other@example.com")).status_code == 403
    assert inventory(client) == 1
    assert cancel(client, booking, buyer).json()["status"] == "cancelled"
    assert cancel(client, booking, buyer).status_code == 409
    assert inventory(client) == 3
    assert client.get("/api/bookings/me", headers=buyer).json()[0]["status"] == "cancelled"


def test_started_event_blocks_purchase_and_cancellation(client, account, admin, event):
    buyer = account()
    booking = reserve(client, event, buyer).json()
    yesterday = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    client.put(f"/api/events/{event['id']}", headers=admin, json={"starts_at": yesterday})
    assert reserve(client, event, buyer).status_code == 409
    assert cancel(client, booking, buyer).status_code == 409
    mine = client.get("/api/bookings/me", headers=buyer).json()[0]
    assert mine["status"] == "confirmed"
    assert mine["event"]["seats_available"] == 2


def compete(call_a, call_b):
    ready = Barrier(2, timeout=10)

    def run(operation):
        ready.wait()
        return operation().status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        return sorted(pool.map(run, [call_a, call_b]))


def test_only_one_request_can_claim_the_last_seat(client, account, admin, event):
    first = account()
    second = account("other@example.com")
    client.put(f"/api/events/{event['id']}", headers=admin, json={"seats_available": 1})
    assert compete(lambda: reserve(client, event, first), lambda: reserve(client, event, second)) == [
        201,
        409,
    ]
    assert inventory(client) == 0
    histories = [client.get("/api/bookings/me", headers=h).json() for h in (first, second)]
    assert sum(len(history) for history in histories) == 1


def test_simultaneous_cancellations_restore_seats_once(client, account, event):
    owner = account()
    booking = reserve(client, event, owner, tickets=3).json()
    assert compete(lambda: cancel(client, booking, owner), lambda: cancel(client, booking, owner)) == [
        200,
        409,
    ]
    assert inventory(client) == 3


def test_booking_endpoints_require_authentication(client):
    assert client.post("/api/events/1/book", json={"tickets": 1}).status_code == 401
    assert client.post("/api/bookings/1/cancel").status_code == 401
    assert client.get("/api/bookings/me").status_code == 401


def test_booking_and_cancellation_close_at_exact_start_time(client, account, event, monkeypatch):
    buyer = account()
    booking = reserve(client, event, buyer).json()
    monkeypatch.setattr("backend.bookings.utc_now", lambda: datetime.fromisoformat(event["starts_at"]))
    assert reserve(client, event, buyer).status_code == 409
    assert cancel(client, booking, buyer).status_code == 409
    assert client.get("/api/bookings/me", headers=buyer).json()[0]["status"] == "confirmed"
