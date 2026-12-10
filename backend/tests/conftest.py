import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, update
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

from backend.main import create_app
from backend.models import User


@pytest.fixture
def test_database_url(tmp_path):
    url = os.getenv("AFTERHOURS_TEST_POSTGRES_URL")
    if not url:
        yield f"sqlite:///{tmp_path / 'test.db'}"
        return

    # Each test owns a fresh schema so parallel runs cannot erase each other's records.
    schema = "afterhours_test_" + uuid4().hex
    engine = create_engine(url)
    with engine.begin() as connection:
        connection.execute(CreateSchema(schema))
    try:
        isolated_url = make_url(url).update_query_dict({"options": f"-csearch_path={schema}"})
        yield isolated_url.render_as_string(hide_password=False)
    finally:
        with engine.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        engine.dispose()


@pytest.fixture
def client(test_database_url):
    app = create_app(test_database_url)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def account(client):
    def register(email="guest@example.com", *, admin=False):
        r = client.post(
            "/api/auth/register",
            json={
                "name": "Guest",
                "email": email,
                "password": "paper-lanterns-27",
            },
        )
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
        "code": "AFTER-01",
        "name": "Echo Patterns",
        "venue": "The Signal Room",
        "category": "Music",
        "starts_at": (datetime.now(UTC) + timedelta(days=7)).isoformat(),
        "price_paise": 50000,
        "seats_available": 3,
    }
