"""Assemblage des dépendances RÉELLES du pipeline (API et CLI) : une seule PolicyGuard partagée.

Le checkpointer LangGraph est un fichier SQLite à part (data/checkpoints.sqlite3) ; la base applicative reste
data/app.sqlite3. Aucun secret n'est lu ici : chaque client lit sa clé dans Settings au moment de l'appel.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from app.core.config import get_settings
from app.core.costs import CostTracker
from app.core.events import EventBus
from app.core.policy import PolicyGuard
from app.graph.nodes import PipelineDeps
from app.graph.runner import PipelineRunner
from app.providers.browser import PlaywrightRenderer
from app.providers.exa import ExaProvider
from app.providers.firecrawl import FirecrawlProvider
from app.providers.goodbarber.gateway import LiveGoodBarberGateway
from app.providers.llm import OpenAIClient
from app.providers.opendata import DataFairClient
from app.providers.tavily import TavilyProvider
from app.services.capability_registry import CapabilityRegistry
from app.storage.artifacts import ArtifactStore
from app.storage.db import make_engine, make_session_factory


def checkpoint_path() -> Path:
    return get_settings().data_dir / "checkpoints.sqlite3"


@asynccontextmanager
async def live_runner() -> AsyncIterator[PipelineRunner]:
    settings = get_settings()
    engine = make_engine()
    sessions = make_session_factory(engine)
    guard = PolicyGuard()
    crawler = FirecrawlProvider(guard=guard)
    llm = OpenAIClient(guard=guard)
    exa, tavily = ExaProvider(guard=guard), TavilyProvider(guard=guard)
    open_data = DataFairClient(guard=guard)

    @asynccontextmanager
    async def renderer_factory(output_dir: Path) -> AsyncIterator[PlaywrightRenderer]:
        async with PlaywrightRenderer(guard=guard, output_dir=output_dir) as renderer:
            yield renderer

    deps = PipelineDeps(
        sessions=sessions,
        store=ArtifactStore(sessions),
        events=EventBus(sessions),
        cost=CostTracker(),
        guard=guard,
        llm=llm,
        crawler=crawler,
        renderer_factory=renderer_factory,
        gateway_factory=lambda: LiveGoodBarberGateway(guard=guard),
        registry_loader=CapabilityRegistry.load,
        data_dir=settings.data_dir,
        searchers={"exa": exa, "tavily": tavily, "firecrawl_search": crawler},
        open_data=open_data,
        brand_agent=True,  # P07 : mesure fine + médias téléchargés + agent brand (vision)
    )
    checkpoint_path().parent.mkdir(parents=True, exist_ok=True)
    try:
        async with AsyncSqliteSaver.from_conn_string(str(checkpoint_path())) as saver:
            yield PipelineRunner(deps, saver)
    finally:
        await crawler.aclose()
        for provider in (exa, tavily, open_data):
            await provider.aclose()
        await llm.client.aclose()
        engine.dispose()
