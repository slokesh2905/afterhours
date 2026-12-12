from datetime import UTC, datetime, timedelta

from test_bookings import cancel, event, reserve  # noqa: F401


def test_sales_uses_confirmed_snapshot_prices_and_includes_past_and_empty_events(
    client, account, admin, event, event_data
):
    buyer = account()
    cancelled = reserve(client, event, buyer).json()
    assert cancel(client, cancelled, buyer).status_code == 200
    assert reserve(client, event, buyer, 2).status_code == 201
    assert client.put(f"/api/events/{event['id']}", headers=admin, json={"price_paise": 90000}).status_code == 200
    empty = client.post("/api/events", headers=admin, json={
        **event_data, "code": "PAST", "starts_at": (datetime.now(UTC) - timedelta(days=1)).isoformat(),
        "seats_available": 0,
    }).json()
    sold_out = client.post("/api/events", headers=admin, json={
        **event_data, "code": "SOLD", "seats_available": 0,
    }).json()
    assert client.post(f"/api/events/{sold_out['id']}/waitlist", headers=buyer).status_code == 201
    response = client.get("/api/admin/sales", headers=admin)
    assert response.status_code == 200
    report = response.json()
    rows = {row["event"]["id"]: row for row in report["events"]}
    assert rows[event["id"]] | {"event": None} == {
        "event": None, "tickets_sold": 2, "bookings": 1, "cancelled_bookings": 1,
        "revenue_paise": 100000, "fill_rate": 2 / 3, "waitlist_count": 0, "seats_available": 1,
    }
    assert all(rows[empty["id"]][key] == 0 for key in report["totals"])
    assert rows[sold_out["id"]]["waitlist_count"] == 1
    assert report["totals"] == {
        "tickets_sold": 2, "bookings": 1, "cancelled_bookings": 1, "revenue_paise": 100000,
        "fill_rate": 2 / 3, "waitlist_count": 1, "seats_available": 1,
    }


def test_sales_is_admin_only(client, account):
    assert client.get("/api/admin/sales").status_code == 401
    assert client.get("/api/admin/sales", headers=account()).status_code == 403
