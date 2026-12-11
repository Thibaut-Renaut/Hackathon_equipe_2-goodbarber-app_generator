"""Faux GoodBarber initialisé avec les VRAIES réponses du spike (fixtures/spike/, copiées de
data/goodbarber/tests/, sans secret) + registre de test + blueprint d'exemple du kit."""

from __future__ import annotations

import copy
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest

from app.core.config import get_settings
from app.core.policy import PolicyGuard
from app.providers.base import ProviderCallContext
from app.providers.goodbarber.gateway import mcp_payload
from app.services.capability_registry import CapabilityRegistry
from app.storage.db import make_engine, make_session_factory
from app.storage.files import ProjectPaths
from app.storage.models import Project
from tests.graph.fakes import FakeGoodBarber

HERE = Path(__file__).parent
SPIKE = HERE / "fixtures" / "spike"
PROJECT_ID = "prj_01JH0000000000000000000000"


def spike(name: str) -> dict[str, Any]:
    return json.loads((SPIKE / name).read_text(encoding="utf-8"))


class SpikeGoodBarber(FakeGoodBarber):
    """État distant = app de test « testhackaton » telle que relue pendant le spike (2026-12-10)."""

    def __init__(self, guard: PolicyGuard) -> None:
        super().__init__(guard)
        self.sections = [dict(s) for s in spike("read_sections.json")["response"]]
        article_sections = mcp_payload(spike("mcp_content_sections_article.json")["result"])["sections"]
        self.categories = {int(s["id"]): int(s["categories"][0]["id"]) for s in article_sections}
        self.articles = [
            {**a, "category_ids": [c["id"] for c in a.get("categories") or []]}
            for a in mcp_payload(spike("mcp_content_articles.json")["result"])["items"]
        ]
        colors = spike("p04_colors_readback.json")["values"]
        self.values = {
            "colors.apply_palette": {
                k: colors[k]["value"]
                for k in ("header.background_color", "header.title_color", "main.color_1")
            },
            "preview_icon.update_name": {
                "app.name": spike("p04_name_before.json")["values"]["app.name"]["value"]
            },
            "general.update_design": {"title.text": "testhackaton"},  # non relu au spike : valeur supposée
            "fonts.apply_palette": self.values["fonts.apply_palette"],
            "navigation.change_mode": self.values["navigation.change_mode"],
        }


class InvisibleWrites(SpikeGoodBarber):
    """Écriture acceptée mais rubrique jamais relue : état distant ambigu."""

    async def list_sections(self, ctx: ProviderCallContext) -> list[dict[str, Any]]:
        self._read(ctx)
        return [s for s in copy.deepcopy(self.sections) if s["id"] < 200 or s["id"] > 10_000]


@dataclass
class Env:
    registry: CapabilityRegistry
    guard: PolicyGuard
    gb: SpikeGoodBarber
    sessions: Any
    paths: ProjectPaths

    def ctx(self, node_id: str) -> ProviderCallContext:
        return ProviderCallContext(run_id="run_test", node_id=node_id)


def registry() -> CapabilityRegistry:
    path = HERE.parent / "graph" / "fixtures" / "capabilities_test.json"
    return CapabilityRegistry(json.loads(path.read_text(encoding="utf-8")))


def example(name: str) -> dict[str, Any]:
    path = get_settings().schemas_dir / "examples" / "valid" / f"{name}.json"
    return json.loads(path.read_text(encoding="utf-8"))


def blueprint(**changes: Any) -> dict[str, Any]:
    """Blueprint d'exemple du kit : Chambres (articles), À découvrir (carte), Contact + réservation."""
    bp = example("app-blueprint")
    bp["sections"].append(
        {
            "section_id": "sec_booking",
            "section_type": "booking",
            "title": "Réserver",
            "purpose": "Réserver une chambre en ligne",
            "data_source": {"kind": "external_url", "url": "https://www.example.com/reserver"},
            "content_refs": [],
            "priority": 5,
            "rationale": "Demande fréquente des clients",
            "fallback_section_types": [],
        }
    )
    bp.update(changes)
    return bp


def contents() -> dict[str, dict[str, Any]]:
    return {c["content_id"]: c for c in example("content-package")["items"]}


def project_sessions(path: Path) -> Any:
    sessions = make_session_factory(make_engine(path))
    with sessions.begin() as session:
        session.add(Project(project_id=PROJECT_ID, name="Jardins du Golfe"))
    return sessions


@pytest.fixture
def env(tmp_path: Path) -> Env:
    guard = PolicyGuard(get_settings().config["tool_policies"])
    sessions = project_sessions(tmp_path / "app.sqlite3")
    return Env(
        registry(), guard, SpikeGoodBarber(guard), sessions, ProjectPaths(PROJECT_ID, tmp_path).ensure()
    )
