"""Point d'entrée FastAPI. Lancer : uv run uvicorn app.main:create_app --factory --reload"""

from __future__ import annotations

import json

from fastapi import FastAPI

from app.core.config import get_settings
from app.core.logging import configure_logging


def _schema_version() -> str:
    intake = get_settings().schemas_dir / "project-intake.schema.json"
    return json.loads(intake.read_text(encoding="utf-8"))["properties"]["schema_version"]["const"]


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)
    app = FastAPI(title="GoodBarber AI Builder", version="0.1.0")
    schema_version = _schema_version()

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "schema_version": schema_version}

    return app
