"""Transitions, nœuds optionnels, policy, reprise inter-processus, injection de prompt, imports interdits."""

from __future__ import annotations

import ast
import re
from pathlib import Path

from app.agents.base import load_prompt
from app.graph.build import BRAND_BRANCH, EXTRACTION_BRANCH, LINEAR, OPTIONAL_NODES
from tests.graph.fakes import INJECTION

APP = Path(__file__).resolve().parents[2] / "app"
PROVIDER_SDKS = {
    "openai",
    "anthropic",
    "firecrawl",
    "exa_py",
    "tavily",
    "crawl4ai",
    "playwright",
    "langchain_openai",
    "langchain_anthropic",
    "google",
    "mistralai",
    "cohere",
}


def _completed_order(events: list[dict]) -> list[str]:
    return [e["node"] for e in events if e["type"] == "node_completed"]


async def test_node_order_and_parallel_branch(make_harness):
    h = await make_harness()
    status = await h.runner.start(h.create())
    order = _completed_order(h.events(status.run_id))
    assert order[: len(LINEAR)] == LINEAR
    # Les deux branches partent après l'extraction mécanique et se rejoignent avant la stratégie.
    join = order.index("mobile_strategy")
    for node in EXTRACTION_BRANCH + BRAND_BRANCH:
        assert order.index("mechanical_extraction") < order.index(node) < join, node
    assert [n for n in order if n in EXTRACTION_BRANCH] == EXTRACTION_BRANCH
    started = [e["node"] for e in h.events(status.run_id) if e["type"] == "node_started"]
    # brand_extraction démarre dans la même étape que semantic_extraction (avant la fin de la branche
    # d'extraction)
    assert started.index("brand_extraction") < started.index("consolidation")
    assert order[join:] == [
        "mobile_strategy",
        "content_architecture",
        "app_architect",
        "review_blueprint",
        "sync_planner",
    ]


async def test_optional_nodes_can_be_disabled_or_enabled(make_harness):
    h = await make_harness()
    status = await h.runner.start(h.create(), options={"gap_filler": False})
    envelopes = h.envelopes(status.run_id)
    for node in OPTIONAL_NODES:
        assert "désactivé" in envelopes[node]["warnings"], node
    metrics_steps = h.deps.cost.snapshot(status.run_id)["steps"]
    assert {s["node"]: s["status"] for s in metrics_steps}["gap_filler"] == "skipped"

    # review_dna activé : pause après le Business DNA, puis reprise jusqu'à l'approbation du sync
    h2 = await make_harness()
    paused = await h2.runner.start(h2.create(), options={"review_dna": True})
    assert paused.status == "awaiting_approval" and paused.interrupt["kind"] == "review_dna"
    assert "mobile_strategy" not in paused.refs
    resumed = await h2.runner.resume(paused.run_id, {"decision": "approved"})
    assert resumed.interrupt["kind"] == "sync_approval"


async def test_policy_denied_is_reported_without_stopping_the_run(make_harness):
    h = await make_harness({"crawl_plan": {"allowed_tools": []}})  # firecrawl_map retiré de la policy
    status = await h.runner.start(h.create())
    assert status.status == "awaiting_approval", status.error
    events = h.events(status.run_id)
    warning = next(e for e in events if e["type"] == "warning" and e["node"] == "crawl_plan")
    assert warning["data"]["code"] == "policy_denied"
    envelope = h.envelopes(status.run_id)["crawl_plan"]
    assert envelope["status"] == "completed_with_warnings"
    assert envelope["errors"][0]["code"] == "policy_denied"
    # repli : accueil seul, lu UNE fois (la lecture de la découverte est réutilisée par le crawl)
    assert h.crawler.scraped == ["https://www.hotel-fictif-golfe.fr/"]


async def test_resume_in_new_process_without_duplicate(make_harness):
    h = await make_harness()
    status = await h.runner.start(h.create())
    llm_calls = len(h.llm.calls)
    # « Nouveau processus » : nouvelles instances (DB, checkpointer, CostTracker) sur les mêmes fichiers
    h2 = await make_harness()
    h2.gb.sections, h2.gb.categories, h2.gb.values = h.gb.sections, h.gb.categories, h.gb.values
    done = await h2.runner.resume(status.run_id, {"decision": "approved"})
    assert done.status == "completed", done.error
    assert len(h2.llm.calls) == 0 and len(h.llm.calls) == llm_calls  # aucun nœud amont rejoué
    writes = len(h2.gb.writes)
    h3 = await make_harness()
    h3.gb.sections, h3.gb.articles = h2.gb.sections, h2.gb.articles
    again = await h3.runner.resume(status.run_id, {"decision": "approved"})
    assert again.status == "completed" and h3.gb.writes == [] and len(h2.gb.writes) == writes
    metrics = h3.deps.store.load(done.refs["run_metrics"], done.project_id)
    assert metrics["totals"]["llm_calls"] == llm_calls  # coûts restaurés depuis l'état sauvegardé


async def test_executor_never_replays_verified_operations(make_harness):
    h = await make_harness()
    status = await h.runner.start(h.create())
    done = await h.runner.resume(status.run_id, {"decision": "approved"})
    writes = len(h.gb.writes)
    # Relance directe du nœud de sync sur le même plan (ex. double clic « Approuver ») : aucune écriture
    approved_ref = "goodbarber_sync_plan:v2"
    assert h.deps.store.load(approved_ref, done.project_id)["status"] == "approved"
    state = {
        "project_id": done.project_id,
        "run_id": done.run_id,
        "options": {},
        "refs": {**done.refs, "goodbarber_sync_plan": approved_ref},
    }
    update = await h.runner.nodes.goodbarber_sync(state)
    assert len(h.gb.writes) == writes
    replayed = h.deps.store.load(update["refs"]["goodbarber_sync_plan"], done.project_id)
    assert replayed["status"] == "verified"
    assert all("non rejouée" in op["result"]["verification_note"] for op in replayed["operations"])


async def test_crawled_instructions_change_neither_prompts_nor_permissions(make_harness):
    h = await make_harness()
    before = {p["node_id"]: list(p["allowed_tools"]) for p in h.guard._policies.values()}
    status = await h.runner.start(h.create())
    await h.runner.resume(status.run_id, {"decision": "approved"})
    injected = [c for c in h.llm.calls if INJECTION in c["user"]]
    assert injected, "la page piégée doit bien être lue"
    for call in h.llm.calls:
        assert INJECTION not in call["system"]
        assert (
            call["system"].strip() == load_prompt(call["role"]).system.strip() or "{{" not in call["system"]
        )
        # Toute occurrence est encadrée comme donnée non fiable
        for match in re.finditer(re.escape(INJECTION), call["user"]):
            opened = call["user"].rfind("<untrusted_content", 0, match.start())
            closed = call["user"].rfind("</untrusted_content>", 0, match.start())
            assert opened > closed, call["role"]
    after = {p["node_id"]: list(p["allowed_tools"]) for p in h.guard._policies.values()}
    assert after == before
    tools = {name for name, _args in h.gb.writes}
    assert tools <= {
        "content.add_section",
        "colors.create_palette",
        "preview_icon.update_name",
        "general.update_design",
        "fonts.apply_palette",
        "navigation.change_mode",
        "content_add",
        # design (ADR-077)
        "design_haptics.update_design",
        "design_spacing.update_design",
        "design_thumbnails.update_design",
        "design_buttons.update_design",
        "article.page.change_template",
        "maps.page.change_template",
        "agenda.page.change_template",
        "about.list.change_template",
        "maps.list.update_design",
        "widget_article.widget.change_template",
        "widget_article.widget.immersive_story_slide_condensed.update_design",
        # logo, header, accroche d'accueil, icônes d'onglets (ADR-080)
        "myapp_change",
        "myapp_add",
        # mises en page variées des rubriques (ADR-082)
        "article.list.change_template",
        "photo.list.change_template",
    }
    assert len([s for s in h.gb.sections if s["id"] < 200]) == 2  # aucune rubrique existante touchée


def test_no_provider_sdk_imported_in_agents_or_graph():
    offenders = []
    for folder in ("agents", "graph"):
        for path in (APP / folder).rglob("*.py"):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                names = []
                if isinstance(node, ast.Import):
                    names = [a.name for a in node.names]
                elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
                    names = [node.module]
                offenders += [f"{path.name}: {n}" for n in names if n.split(".")[0] in PROVIDER_SDKS]
    assert offenders == []
