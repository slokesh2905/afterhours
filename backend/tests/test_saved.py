from test_bookings import event, reserve  # noqa: F401


def save_path(event_id):
    return f"/api/events/{event_id}/save"


def test_saved_is_private_idempotent_and_newest_first(client, account, admin, event, event_data):
    first = account()
    second = account("other@example.com")
    newer = client.post("/api/events", headers=admin, json={**event_data, "code": "NEW"}).json()
    for row in (event, newer, event):
        assert client.put(save_path(row["id"]), headers=first).status_code == 204
    assert client.get("/api/saved/me", headers=first).json() == [newer, event]
    assert client.get("/api/saved/me", headers=second).json() == []
    for _ in range(2):
        assert client.delete(save_path(event["id"]), headers=first).status_code == 204
    assert client.get("/api/saved/me", headers=first).json() == [newer]


def test_saved_auth_and_unknown_event(client, account):
    buyer = account()
    for method in (client.put, client.delete):
        assert method(save_path(999)).status_code == 401
        assert method(save_path(999), headers=buyer).status_code == 404
    assert client.get("/api/saved/me").status_code == 401


def test_event_delete_cascades_saves_only_when_delete_commits(client, account, admin, event, event_data):
    buyer = account()
    disposable = client.post("/api/events", headers=admin, json={**event_data, "code": "NEW"}).json()
    for row in (event, disposable):
        assert client.put(save_path(row["id"]), headers=buyer).status_code == 204
    assert reserve(client, event, buyer).status_code == 201
    assert client.delete(f"/api/events/{event['id']}", headers=admin).status_code == 409
    assert client.delete(f"/api/events/{disposable['id']}", headers=admin).status_code == 204
    assert [row["id"] for row in client.get("/api/saved/me", headers=buyer).json()] == [event["id"]]
