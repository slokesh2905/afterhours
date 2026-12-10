"""Same-origin entry point for the compiled React app and the FastAPI service."""
from pathlib import Path

from fastapi.staticfiles import StaticFiles

from backend.main import app

assets = Path(__file__).resolve().parent / "frontend" / "dist"
app.mount("/", StaticFiles(directory=assets, html=True), name="web")
