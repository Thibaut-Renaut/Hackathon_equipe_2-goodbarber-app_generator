"""Types partagés des fournisseurs externes.

Les agents et services n'appellent jamais un SDK ou une API directement : ils passent par ces interfaces.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any, Protocol


class CostRecorder(Protocol):
    """Implémentée par app.core.costs.CostTracker (P02) ; NullCostRecorder pour scripts et tests."""

    def record_provider(self, run_id: str, node: str, provider_call: str, count: int = 1) -> None: ...

    def record_llm(
        self, run_id: str, node: str, model: str, input_tokens: int, output_tokens: int, duration_ms: int
    ) -> None: ...

    def check_budget(self, run_id: str) -> None: ...


class NullCostRecorder:
    def record_provider(self, run_id: str, node: str, provider_call: str, count: int = 1) -> None:
        return None

    def record_llm(
        self, run_id: str, node: str, model: str, input_tokens: int, output_tokens: int, duration_ms: int
    ) -> None:
        return None

    def check_budget(self, run_id: str) -> None:
        return None


@dataclass
class ProviderCallContext:
    run_id: str
    node_id: str
    registry_domains: frozenset[str] = frozenset()  # domaines du Source Registry (policy "registry")
    cost: CostRecorder = field(default_factory=NullCostRecorder)


@dataclass
class SearchHit:
    url: str
    title: str | None
    snippet: str | None
    score: float | None  # None si le fournisseur n'en donne pas (Exa en mode auto)
    provider: str  # exa | tavily | firecrawl_search
    query: str
    rank: int  # position dans la réponse du fournisseur (1 = premier)
    published_at: str | None = None
    raw: dict[str, Any] = field(default_factory=dict, repr=False)


@dataclass
class ScrapeResult:
    url: str  # URL demandée
    final_url: str  # URL après redirections
    status_code: int | None
    html: str | None
    markdown: str | None
    links: list[str]
    metadata: dict[str, Any]
    provider: str
    duration_ms: int


@dataclass
class RenderResult:
    url: str
    final_url: str
    viewport: str
    html: str
    screenshot_paths: list[str]
    # {selector: {count, area, values{prop: valeur dominante}, variants{prop: {valeur: surface}}}}
    computed_styles: dict[str, Any]
    loaded_fonts: list[dict[str, str]]
    blocked_requests: list[str]
    duration_ms: int
    hidden_overlays: list[str] = field(default_factory=list)  # bandeaux de consentement masqués (sans clic)
    # résultats des sondes (`probes` de render) : {nom: valeur renvoyée, ou {"error": type} en cas d'échec}
    probes: dict[str, Any] = field(default_factory=dict)


# Sonde exécutée sur la page déjà chargée et mesurée, avant fermeture (ex. états hover/focus, CSSOM).
# Reçoit la page Playwright ; les requêtes restent filtrées par UrlSafety.
PageProbe = Callable[[Any], Awaitable[Any]]


class SearchProvider(Protocol):
    name: str

    async def search(self, query: str, *, max_results: int, ctx: ProviderCallContext) -> list[SearchHit]: ...


class Crawler(Protocol):
    name: str

    async def map(self, url: str, *, limit: int, ctx: ProviderCallContext) -> list[str]: ...

    async def scrape(self, url: str, *, ctx: ProviderCallContext) -> ScrapeResult: ...


class BrowserRenderer(Protocol):
    async def render(
        self,
        url: str,
        *,
        ctx: ProviderCallContext,
        viewport: str = "mobile",
        screenshot: bool = True,
        computed_styles: list[str] | None = None,
        probes: dict[str, PageProbe] | None = None,
    ) -> RenderResult: ...
