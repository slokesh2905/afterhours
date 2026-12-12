from datetime import UTC, datetime, timedelta

import pytest


def test_public_detail_includes_started_events(client, admin, event_data):
    past = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    event = client.post("/api/events", headers=admin, json={**event_data, "starts_at": past}).json()
    assert client.get("/api/discover").json() == []
    assert client.get(f"/api/discover/{event['id']}").json() == event
    assert client.get("/api/discover/999").status_code == 404


@pytest.mark.parametrize(
    "sort,codes",
    [("date", ["A", "B", "C"]), ("price_asc", ["B", "C", "A"]),
     ("price_desc", ["A", "C", "B"]), ("seats_left", ["C", "A", "B"])],
)
def test_discovery_sorts_and_counts_before_pagination(client, admin, event_data, sort, codes):
    for code, price, seats in [("A", 300, 2), ("B", 100, 3), ("C", 200, 1)]:
        response = client.post("/api/events", headers=admin, json={
            **event_data, "code": code, "price_paise": price, "seats_available": seats,
        })
        response.raise_for_status()
    response = client.get("/api/discover", params={"sort": sort, "limit": 1, "offset": 1})
    assert response.headers["X-Total-Count"] == "3"
    assert [row["code"] for row in response.json()] == [codes[1]]
    filtered = client.get("/api/discover", params={"min_price_paise": 200, "offset": 99})
    assert filtered.headers["X-Total-Count"] == "2"
    assert filtered.json() == []


@pytest.mark.parametrize("query", ["sort=bad", "limit=0", "limit=101", "offset=-1"])
def test_discovery_validates_sort_and_pagination(client, query):
    assert client.get(f"/api/discover?{query}").status_code == 422
