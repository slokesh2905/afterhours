"""Same-origin entry point for the compiled React app and the FastAPI service."""
from pathlib import Path

from starlette.exceptions import HTTPException
from fastapi.staticfiles import StaticFiles

from backend.main import app

assets = Path(__file__).resolve().parent / "frontend" / "dist"


class WebFiles(StaticFiles):
    async def get_response(self, path, scope):
        url = scope["path"]
        if url == "/api" or url.startswith(("/api/", "/docs/", "/redoc/", "/openapi.json/")):
            raise HTTPException(404)
        try:
            return await super().get_response(path, scope)
        except HTTPException as error:
            if (error.status_code != 404 or url in {"/docs", "/redoc", "/openapi.json"}
                    or url.startswith(("/assets/", "/images/"))):
                raise
            return await super().get_response("index.html", scope)


app.mount("/", WebFiles(directory=assets, html=True, check_dir=False), name="web")
