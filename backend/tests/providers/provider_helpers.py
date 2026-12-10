"""Utilitaires des tests fournisseurs (fixtures JSON, fausses clés, contexte d'appel)."""

from __future__ import annotations

import json
from pathlib import Path

from app.providers.base import ProviderCallContext

FIXTURES = Path(__file__).parent / "fixtures"
FAKE_KEYS = {
    "exa_api_key": "exa-FAKE-KEY-123456",
    "tavily_api_key": "tvly-FAKE-KEY-123456",
    "firecrawl_api_key": "fc-FAKE-KEY-123456",
}


def fixture_json(name: str):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def make_ctx(node: str = "source_discovery", registry: tuple[str, ...] = ()) -> ProviderCallContext:
    return ProviderCallContext(run_id="run_test", node_id=node, registry_domains=frozenset(registry))
