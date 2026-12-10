"""Point d'entrée FastAPI. Lancer : uv run uvicorn app.main:create_app --factory --reload"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager

from fastapi import FastAPI

from app.api.runs import build_router, demo_router
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.core.tracing import configure_tracing
from app.graph.runner import PipelineRunner


def _schema_version() -> str:
    intake = get_settings().schemas_dir / "project-intake.schema.json"
    return json.loads(intake.read_text(encoding="utf-8"))["properties"]["schema_version"]["const"]


def create_app(
    runner_context: Callable[[], AbstractAsyncContextManager[PipelineRunner]] | None = None,
) -> FastAPI:
    """`runner_context` : fabrique du PipelineRunner (tests) ; par défaut, les fournisseurs réels."""
    settings = get_settings()
    configure_logging(settings.log_level)
    configure_tracing(settings)
    schema_version = _schema_version()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if runner_context is None:
            from app.graph.runtime import live_runner  # noqa: PLC0415 (évite Playwright/httpx au simple import)

            context = live_runner()
        else:
            context = runner_context()
        async with context as runner:
            app.state.runner = runner
            yield

    app = FastAPI(title="GoodBarber AI Builder", version="0.1.0", lifespan=lifespan)

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "schema_version": schema_version}

    app.include_router(build_router())
    app.include_router(demo_router())
    return app
