import os
from pathlib import Path

from fastapi import Request
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import Session

DEFAULT_URL = f"sqlite:///{Path(__file__).resolve().parent / 'afterhours.db'}"


def application_engine(database_url: str | None = None):
    url = database_url or os.getenv("DATABASE_URL", DEFAULT_URL)
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql://", 1)
    options = {"check_same_thread": False, "timeout": 15} if url.startswith("sqlite") else {}
    engine = create_engine(url, connect_args=options)
    if engine.dialect.name == "sqlite":

        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

    return engine


def database(request: Request):
    # Closing on an exception rolls back every uncommitted write in the request.
    with Session(request.app.state.engine, expire_on_commit=False) as db:
        yield db


def ensure_columns(engine):
    """Add columns introduced after a table was first created.

    ``create_all`` creates missing tables but never alters existing ones, and this project
    has no migration tool. Each step checks first, so it is safe to run on every startup.
    """
    existing = {column["name"] for column in inspect(engine).get_columns("waitlist_entries")}
    if "tickets" not in existing:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE waitlist_entries ADD COLUMN tickets INTEGER NOT NULL DEFAULT 1"))
