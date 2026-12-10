import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from sqlalchemy import create_engine, event

from . import auth, bookings, events
from .models import Base


DEFAULT_URL = f"sqlite:///{Path(__file__).resolve().parent / 'afterhours.db'}"


def create_app(database_url: str | None = None):
    url = database_url or os.getenv("DATABASE_URL", DEFAULT_URL)
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql://", 1)
    options = {"check_same_thread": False, "timeout": 15} if url.startswith("sqlite") else {}
    engine = create_engine(url, connect_args=options)
    if engine.dialect.name == "sqlite":
        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")

    @asynccontextmanager
    async def lifespan(_):
        Base.metadata.create_all(engine)
        yield
        engine.dispose()

    api = FastAPI(title="Afterhours", version="1.0", lifespan=lifespan)
    api.state.engine = engine
    api.include_router(auth.router)
    api.include_router(events.router)
    api.include_router(bookings.router)
    return api


app = create_app()
