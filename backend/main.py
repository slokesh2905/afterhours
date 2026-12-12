from contextlib import asynccontextmanager

from fastapi import FastAPI

from . import auth, bookings, events, holds, sales, saved, waitlist
from .database import application_engine, ensure_columns
from .models import Base


def create_app(database_url: str | None = None):
    engine = application_engine(database_url)

    @asynccontextmanager
    async def lifespan(_):
        Base.metadata.create_all(engine)
        ensure_columns(engine)
        yield
        engine.dispose()

    api = FastAPI(title="Afterhours", version="1.0", lifespan=lifespan)
    api.state.engine = engine
    api.include_router(auth.router)
    api.include_router(events.router)
    api.include_router(bookings.router)
    api.include_router(holds.router)
    api.include_router(saved.router)
    api.include_router(waitlist.router)
    api.include_router(sales.router)
    return api


app = create_app()
