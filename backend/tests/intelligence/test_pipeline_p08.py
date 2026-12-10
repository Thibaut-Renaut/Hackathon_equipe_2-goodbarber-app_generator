"""P08 dans le graphe (fournisseurs simulés) : gap filler tracé, sélection de contexte journalisée."""

from __future__ import annotations

import json

from tests.graph.conftest import make_harness  # noqa: F401  (fixture)


async def test_graph_traces_gap_filler_and_context_selection(make_harness):  # noqa: F811
    h = await make_harness()
    project_id = h.create()
    status = await h.runner.start(project_id)
    assert status.status == "awaiting_approval", status.error
    run_dir = h.data_dir / "runs" / status.run_id

    trace = json.loads((run_dir / "gap_filler.json").read_text(encoding="utf-8"))
    assert trace["bounds"]["max_passes"] == 1
    assert len(trace["passes"]) <= 1
    assert set(trace["remaining"]) <= set(trace["initial_gaps"])
    assert all(g["recommended_action"] == "ask_user" for g in trace["unresolved_dna_gaps"])

    dna = h.deps.store.load(status.refs["business_dna"], project_id)
    for gap in trace["unresolved_dna_gaps"]:
        assert gap in dna["gaps"]

    for node in ("business_dna", "mobile_strategy", "content_architecture"):
        context = json.loads((run_dir / "context" / f"{node}.json").read_text(encoding="utf-8"))
        assert context["counts"]["selected"] == len(context["fact_ids"]) > 0
        assert "triés par famille" in context["rule"]
    explained = [e for e in h.events(status.run_id) if e["type"] == "decision_explained"]
    assert {e["node"] for e in explained} >= {"business_dna", "mobile_strategy", "content_architecture"}

    envelopes = h.envelopes(status.run_id)
    assert envelopes["gap_filler"]["status"] in ("completed", "completed_with_warnings")
