from datetime import UTC, datetime

from scripts.seed import programme


def test_programme_opens_in_the_future_with_unique_event_codes():
    now = datetime(2027, 3, 30, 23, 59, tzinfo=UTC)
    events = programme(now)
    assert len(events) >= 6
    assert len({event["code"] for event in events}) == len(events)
    assert all(event["starts_at"] > now for event in events)
    assert {event["category"] for event in events} >= {"Music", "Art", "Comedy"}
    assert any(event["seats_available"] == 0 for event in events)
