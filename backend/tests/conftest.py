from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from backend.main import create_app
from backend.models import User


@pytest.fixture
def client(tmp_path):
    app = create_app(f"sqlite:///{tmp_path / 'test.db'}")
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def account(client):
    def register(email="guest@example.com", *, admin=False):
        r = client.post("/api/auth/register", json={
            "name": "Guest", "email": email, "password": "paper-lanterns-27",
        })
        r.raise_for_status()
        if admin:
            with Session(client.app.state.engine) as db:
                db.execute(update(User).where(User.email == email).values(role="admin"))
                db.commit()
        return {"Authorization": "Bearer " + r.json()["access_token"]}
    return register


@pytest.fixture
def admin(account):
    return account("admin@example.com", admin=True)


@pytest.fixture
def event_data():
    return {
        "code": "AFTER-01", "name": "Echo Patterns", "venue": "The Signal Room",
        "category": "Music", "starts_at": (datetime.now(UTC) + timedelta(days=7)).isoformat(),
        "price_paise": 50000, "seats_available": 3,
    }
