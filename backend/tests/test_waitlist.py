from datetime import UTC, datetime, timedelta

from test_bookings import cancel, event, reserve  # noqa: F401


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


def test_positions_and_cancel_returns_inventory_without_auto_promotion(client, account, event):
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
        assert entry["event"]["id"] == event["id"]
    assert cancel(client, booking, buyer).json()["event"]["seats_available"] == 3
    for person in people:
        [entry] = client.get("/api/waitlist/me", headers=person).json()
        assert (entry["waiting"], entry["seats_back"], entry["event"]["seats_available"]) == (False, True, 3)
        assert client.get("/api/bookings/me", headers=person).json() == []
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
