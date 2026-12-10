from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from app.core.config import get_settings
from app.core.costs import CostTracker
from app.core.events import EventBus
from app.core.policy import PolicyGuard
from app.graph.nodes import PipelineDeps
from app.graph.runner import PipelineRunner
from app.services.capability_registry import CapabilityRegistry
from app.storage.artifacts import ArtifactStore
from app.storage.db import make_engine, make_session_factory
from tests.graph.fakes import BASE, FakeCrawler, FakeGoodBarber, FakeLLM, FakeRenderer, renderer_factory

FIXTURES = Path(__file__).parent / "fixtures"


@dataclass
class Harness:
    runner: PipelineRunner
    deps: PipelineDeps
    llm: FakeLLM
    crawler: FakeCrawler
    gb: FakeGoodBarber
    renderers: list[FakeRenderer]
    guard: PolicyGuard
    data_dir: Path

    def create(self, **fields: Any) -> str:
        project_id, _ref = self.runner.create_project(
            url=BASE + "/", name="Hôtel Les Jardins du Golfe", location_hint="Porticcio, Corse", **fields
        )
        return project_id

    def events(self, run_id: str) -> list[dict[str, Any]]:
        return self.deps.events.history(run_id)

    def envelopes(self, run_id: str) -> dict[str, dict[str, Any]]:
        folder = self.data_dir / "runs" / run_id / "agent_results"
        return {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(folder.glob("*.json"))}


def make_policies(patch: dict[str, dict[str, Any]] | None = None) -> dict[str, Any]:
    policies = json.loads(json.dumps(get_settings().config["tool_policies"]))
    for p in policies["policies"]:
        p.update((patch or {}).get(p["node_id"], {}))
    return policies


@pytest.fixture
async def make_harness(tmp_path):
    engines = []
    savers = []

    async def build(policy_patch: dict[str, dict[str, Any]] | None = None) -> Harness:
        engine = make_engine(tmp_path / "app.sqlite3")
        engines.append(engine)
        sessions = make_session_factory(engine)
        guard = PolicyGuard(make_policies(policy_patch))
        llm, crawler, gb, renderers = FakeLLM(guard), FakeCrawler(guard), FakeGoodBarber(guard), []
        registry = CapabilityRegistry(
            json.loads((FIXTURES / "capabilities_test.json").read_text(encoding="utf-8"))
        )
        deps = PipelineDeps(
            sessions=sessions,
            store=ArtifactStore(sessions, root=tmp_path),
            events=EventBus(sessions, runs_dir=tmp_path / "runs"),
            cost=CostTracker(),
            guard=guard,
            llm=llm,
            crawler=crawler,
            renderer_factory=renderer_factory(guard, renderers),
            gateway_factory=lambda: gb,
            registry_loader=lambda: registry,
            data_dir=tmp_path,
        )
        saver_cm = AsyncSqliteSaver.from_conn_string(str(tmp_path / "checkpoints.sqlite3"))
        saver = await saver_cm.__aenter__()
        savers.append(saver_cm)
        return Harness(PipelineRunner(deps, saver), deps, llm, crawler, gb, renderers, guard, tmp_path)

    yield build
    for cm in savers:
        await cm.__aexit__(None, None, None)
    for engine in engines:
        engine.dispose()
