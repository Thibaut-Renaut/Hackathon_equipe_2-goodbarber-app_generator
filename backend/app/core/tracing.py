"""Traces LangSmith (optionnelles) : actives seulement si LANGSMITH_TRACING=true et une clé est présente.

Le SDK `langsmith` est déjà installé avec LangGraph ; s'il manque, les traces sont simplement désactivées.
Les variables LANGSMITH_* du .env sont recopiées dans l'environnement du processus, car le SDK lit os.environ.
Jamais de clé ni d'image dans une trace (les appelants ne passent que des textes et des compteurs).
"""

from __future__ import annotations

import logging
import os
from collections.abc import Awaitable, Callable
from typing import Any

from app.core.config import Settings, get_settings

log = logging.getLogger(__name__)


try:  # pragma: no cover - dépend de l'installation
    from langsmith import traceable as _traceable
except ImportError:  # pragma: no cover
    _traceable = None


def configure_tracing(settings: Settings | None = None) -> bool:
    """Active LangSmith si demandé. Retourne True si les traces sont actives."""
    settings = settings or get_settings()
    key = settings.langsmith_api_key.get_secret_value() if settings.langsmith_api_key else ""
    enabled = bool(settings.langsmith_tracing and key and _traceable is not None)
    os.environ["LANGSMITH_TRACING"] = "true" if enabled else "false"
    if enabled:
        os.environ["LANGSMITH_API_KEY"] = key
        if settings.langsmith_endpoint:
            os.environ["LANGSMITH_ENDPOINT"] = settings.langsmith_endpoint
        if settings.langsmith_project:
            os.environ["LANGSMITH_PROJECT"] = settings.langsmith_project
        log.info("Traces LangSmith actives", extra={"project": settings.langsmith_project})
    return enabled


def tracing_enabled() -> bool:
    return _traceable is not None and os.environ.get("LANGSMITH_TRACING", "").lower() == "true"


async def traced[T](
    *,
    name: str,
    run_type: str,
    inputs: dict[str, Any],
    metadata: dict[str, Any],
    fn: Callable[[], Awaitable[T]],
) -> T:
    """Exécute `fn` dans une trace LangSmith si actif, sinon directement."""
    if not tracing_enabled():
        return await fn()

    @_traceable(name=name, run_type=run_type, metadata=metadata)
    async def _run(**_inputs: Any) -> T:
        return await fn()

    return await _run(**inputs)
