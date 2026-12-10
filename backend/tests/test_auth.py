from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import update
from sqlalchemy.orm import Session

from backend.models import AccessToken

ACCOUNT = {"name": "Guest", "email": "guest@example.com", "password": "paper-lanterns-27"}


def test_account_can_register_and_sign_in(client):
    registered = client.post("/api/auth/register", json=ACCOUNT)
    assert registered.status_code == 201
    session = registered.json()
    assert session["user"]["role"] == "user"
    assert session["user"]["email"] == ACCOUNT["email"]
    assert "password" not in session["user"]
    login = client.post("/api/auth/login", json={k: ACCOUNT[k] for k in ("email", "password")})
    assert login.status_code == 200
    assert login.json()["user"] == session["user"]
    assert login.json()["access_token"] != session["access_token"]


def test_account_identity_is_case_insensitive(client):
    client.post("/api/auth/register", json=ACCOUNT)
    response = client.post("/api/auth/register", json={**ACCOUNT, "email": "GUEST@example.com"})
    assert response.status_code == 409


def test_wrong_password_and_unknown_email_have_the_same_error(client):
    client.post("/api/auth/register", json=ACCOUNT)
    replies = [
        client.post("/api/auth/login", json={"email": email, "password": "wrong-password"})
        for email in (ACCOUNT["email"], "unknown@example.com")
    ]
    assert [r.status_code for r in replies] == [401, 401]
    assert replies[0].json() == replies[1].json()


@pytest.mark.parametrize("change", [{"role": "admin"}, {"email": "broken"}, {"password": "short"}])
def test_registration_validates_account_data(client, change):
    assert client.post("/api/auth/register", json={**ACCOUNT, **change}).status_code == 422


def test_expired_and_unrecognized_tokens_cannot_access_personal_bookings(client, account):
    token = account()
    with Session(client.app.state.engine) as db:
        db.execute(update(AccessToken).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))
        db.commit()
    assert client.get("/api/bookings/me", headers=token).status_code == 401
    assert client.get("/api/bookings/me", headers={"Authorization": "Bearer unknown"}).status_code == 401
