"""Graphe complet sur fixtures : artefacts valides, interruption avant sync, reprise sans doublon."""

from __future__ import annotations

import json

from app.contracts.schema_registry import validate
from app.graph.build import NODE_ORDER
from app.storage.artifacts import schema_for
from tests.graph.fakes import PREVIEW_SECRET


async def test_full_graph_until_approval_then_sync(make_harness):
    h = await make_harness()
    project_id = h.create()
    status = await h.runner.start(project_id)

    # 1. Interruption avant toute écriture GoodBarber
    assert status.status == "awaiting_approval", status.error
    assert status.next_nodes == ["sync_approval"]
    assert status.interrupt["kind"] == "sync_approval"
    assert h.gb.writes == []
    plan = h.deps.store.load(status.refs["goodbarber_sync_plan"], project_id)
    assert plan["status"] == "awaiting_approval"
    assert all(op["arguments_valid"] for op in plan["operations"])

    # 2. Approbation : synchronisation, QA, rapport
    done = await h.runner.resume(status.run_id, {"decision": "approved", "reviewer": "test"})
    assert done.status == "completed", done.error
    synced = h.deps.store.load(done.refs["goodbarber_sync_plan"], project_id)
    assert synced["status"] == "verified"
    assert {op["status"] for op in synced["operations"]} == {"verified"}
    created = [s for s in h.gb.sections if s["id"] >= 200]
    assert len(created) == 3 and all(s["state"] == "published" for s in created)
    assert len(h.gb.articles) == 4 and all(a["status"] == "published" for a in h.gb.articles)
    assert h.gb.values["general.update_design"]["title.text"].startswith("Jardins du Golfe")
    assert h.gb.values["colors.apply_palette"]["header.background_color"] == "#1F5E4B"

    # 3. Tous les artefacts produits sont valides contre leur schéma
    for kind, ref in done.refs.items():
        data = h.deps.store.load(ref, project_id)
        assert validate(schema_for(kind), data) == [], kind
    qa = h.deps.store.load(done.refs["qa_report"], project_id)
    assert {c["check_id"]: c["status"] for c in qa["checks"]}["sync.remote_state_matches_plan"] == "passed"

    # 4. Le lien d'aperçu (jeton) n'apparaît nulle part sur disque
    for path in h.data_dir.rglob("*"):
        if path.is_file() and path.suffix in (".json", ".jsonl", ".md"):
            assert "SECRET-PREVIEW-TOKEN" not in path.read_text(encoding="utf-8"), path
    assert PREVIEW_SECRET in h.renderers[-1].rendered


async def test_second_resume_does_not_duplicate_operations(make_harness):
    h = await make_harness()
    status = await h.runner.start(h.create())
    await h.runner.resume(status.run_id, {"decision": "approved"})
    writes = len(h.gb.writes)
    again = await h.runner.resume(status.run_id, {"decision": "approved"})
    assert again.status == "completed"
    assert len(h.gb.writes) == writes


async def test_every_node_has_valid_envelope_and_trace(make_harness):
    h = await make_harness()
    status = await h.runner.start(h.create())
    done = await h.runner.resume(status.run_id, {"decision": "approved"})
    envelopes = h.envelopes(done.run_id)
    for node in NODE_ORDER:
        assert node in envelopes, node
        assert validate("agent-result", envelopes[node]) == [], node
    for name, envelope in envelopes.items():
        assert validate("agent-result", envelope) == [], name
    events = h.events(done.run_id)
    for node in NODE_ORDER:
        assert any(e["type"] == "node_started" and e["node"] == node for e in events), node
        assert any(e["type"] == "node_completed" and e["node"] == node for e in events), node
    assert sum(e["type"] == "review_required" for e in events) == 1
    metrics = h.deps.store.load(done.refs["run_metrics"], done.project_id)
    approval = next(s for s in metrics["steps"] if s["node"] == "sync_approval")
    assert metrics["totals"]["human_interventions"] == 1 and approval["human_wait_ms"] >= 0
    assert json.dumps(events).count("SECRET-PREVIEW-TOKEN") == 0


async def test_rejection_skips_sync(make_harness):
    h = await make_harness()
    status = await h.runner.start(h.create())
    done = await h.runner.resume(status.run_id, {"decision": "rejected", "comments": ["pas maintenant"]})
    assert done.status == "rejected"
    assert h.gb.writes == []
    assert not any(e["node"] == "goodbarber_sync" for e in h.events(done.run_id))


async def test_new_section_category_visible_after_delay(make_harness, monkeypatch):
    """Cas réel P04 : le MCP ne voit la catégorie d'une rubrique neuve qu'après quelques secondes."""
    from app.services.sync_executor import SyncExecutor

    monkeypatch.setattr(SyncExecutor, "category_poll_delay_s", 0)
    h = await make_harness()
    h.gb.category_lag = 3
    status = await h.runner.start(h.create())
    done = await h.runner.resume(status.run_id, {"decision": "approved"})
    plan = h.deps.store.load(done.refs["goodbarber_sync_plan"], done.project_id)
    assert plan["status"] == "verified", [
        o["result"] for o in plan["operations"] if o["status"] != "verified"
    ]
    assert len(h.gb.articles) == 4
