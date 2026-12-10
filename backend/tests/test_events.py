from datetime import UTC, datetime, timedelta

import pytest


def test_event_lifecycle(client, admin, event_data):
    created = client.post("/api/events", json=event_data, headers=admin)
    assert created.status_code == 201
    event = created.json()
    path = "/api/events/" + str(event["id"])
    assert client.get("/api/events", headers=admin).json() == [event]
    assert (
        client.put(path, json={"name": "Echo Chamber"}, headers=admin).json()["name"] == "Echo Chamber"
    )
    assert (
        client.post(path + "/add-seats", json={"seats": 4}, headers=admin).json()["seats_available"] == 7
    )
    assert client.delete(path, headers=admin).status_code == 204
    assert client.get("/api/events", headers=admin).json() == []


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("get", "/api/events", None),
        ("get", "/api/events/search", None),
        ("post", "/api/events", {}),
        ("put", "/api/events/1", {}),
        ("delete", "/api/events/1", None),
        ("post", "/api/events/1/add-seats", {"seats": 1}),
    ],
)
def test_required_routes_check_identity(client, method, path, body):
    assert client.request(method, path, json=body).status_code == 401


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("post", "/api/events", {}),
        ("put", "/api/events/1", {}),
        ("delete", "/api/events/1", None),
        ("post", "/api/events/1/add-seats", {"seats": 1}),
    ],
)
def test_user_cannot_modify_inventory(client, account, method, path, body):
    assert client.request(method, path, json=body, headers=account()).status_code == 403


def test_duplicate_code_rejected_on_create_and_edit(client, admin, event_data):
    client.post("/api/events", json=event_data, headers=admin)
    dup = client.post(
        "/api/events", json={**event_data, "code": event_data["code"].lower()}, headers=admin
    )
    assert dup.status_code == 409
    second = client.post("/api/events", json={**event_data, "code": "OTHER"}, headers=admin).json()
    conflict = client.put(
        f"/api/events/{second['id']}", json={"code": event_data["code"]}, headers=admin
    )
    assert conflict.status_code == 409
    assert {e["code"] for e in client.get("/api/events", headers=admin).json()} == {"AFTER-01", "OTHER"}


def test_discovery_combines_filters_and_excludes_started_events(client, admin, event_data):
    event = client.post("/api/events", json=event_data, headers=admin).json()
    for patch in [
        {"code": "SPORT", "category": "Sports", "name": "Final Match"},
        {"code": "PAST", "starts_at": (datetime.now(UTC) - timedelta(days=1)).isoformat()},
    ]:
        assert client.post("/api/events", json={**event_data, **patch}, headers=admin).status_code == 201
    params = {
        "q": "signal",
        "name": "echo",
        "venue": "SIGNAL",
        "category": "music",
        "date_from": event["starts_at"][:10],
        "date_to": event["starts_at"][:10],
        "min_price_paise": 50000,
        "max_price_paise": 50000,
    }
    assert client.get("/api/events/search", params=params, headers=admin).json() == [event]
    assert len(client.get("/api/discover").json()) == 2
    assert client.get("/api/discover", params={"q": "absent"}).json() == []
    assert client.get("/api/discover", params={"max_price_paise": 49999}).json() == []
    assert client.get("/api/discover", params={"date_to": "2001-01-01"}).json() == []


@pytest.mark.parametrize(
    "patch",
    [
        {"price_paise": -1},
        {"seats_available": -1},
        {"starts_at": "2099-12-10T08:00:00"},
        {"code": " "},
    ],
)
def test_event_fields_are_validated(client, admin, event_data, patch):
    assert client.post("/api/events", json={**event_data, **patch}, headers=admin).status_code == 422
