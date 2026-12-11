"""P09 — nœud sync_planner : rubrique non réalisable conservée dans le blueprint, agent sync_mapper appelé
pour elle seule, proposition vérifiée, diff publié, décision humaine reliée dans le package."""

from __future__ import annotations

import json
import re
from typing import Any

from app.contracts.schema_registry import validate
from tests.graph.fakes import _ids


def _with_booking(llm: Any):  # noqa: ANN202
    def answer(user: str) -> dict[str, Any]:
        pools = {p: _ids(p, user) for p in ("fact", "doc", "aud", "asset", "cnt", "feat")}
        data = llm._answer("app_architect", pools)
        booking = {
            **data["sections"][1],
            "key": "s9",
            "section_type": "booking",
            "title": "Réserver",
            "data_source_kind": "external_url",
            "data_source_url": "https://jardins-du-golfe.example/reserver",
            "content_ids": [],
            "priority": 2,
            "fallback_section_types": [],
        }
        data["sections"].append(booking)
        data["human_decisions_required"].append(
            {"topic": "Rubrique Réserver", "reason": "moteur de réservation à installer", "blocking": False}
        )
        return data

    return answer


def _mapper(calls: list[str]):  # noqa: ANN202
    def answer(user: str) -> dict[str, Any]:
        calls.append(user)
        sid = re.search(r"\b(sec_[0-9A-Z]{26}) \| booking", user).group(1)
        section = {"type": "GBModuleTypeArticle", "title": "Réserver", "published": True}
        return {
            "mappings": [
                {
                    "blueprint_element": sid,
                    "mapping_status": "approximate",
                    "capability_ids": ["cap_content_add_section"],
                    "chosen_alternative": "rubrique d'information",
                    "rationale": "pas d'extension de réservation automatisable",
                }
            ],
            "operations": [
                {
                    "order": 1,
                    "capability_id": "cap_content_add_section",
                    "target_element": sid,
                    "arguments_json": json.dumps(section),
                    "depends_on_orders": [],
                    "expected_effect": "Rubrique « Réserver » créée",
                },
                {
                    "order": 2,
                    "capability_id": "cap_content_delete_section",
                    "target_element": sid,
                    "arguments_json": "{}",
                    "depends_on_orders": [],
                    "expected_effect": "suppression",
                },
            ],
            "manual_checklist": [
                {
                    "task": "Installer le moteur de réservation",
                    "reason": "compte requis",
                    "blueprint_element": sid,
                }
            ],
        }

    return answer


async def test_sync_mapper_handles_only_what_rules_cannot_map(make_harness):
    h = await make_harness()
    calls: list[str] = []
    h.llm.overrides["app_architect"] = _with_booking(h.llm)
    h.llm.overrides["sync_mapper"] = _mapper(calls)
    project_id = h.create()
    status = await h.runner.start(project_id)
    assert status.status == "awaiting_approval", status.error

    blueprint = h.deps.store.load(status.refs["app_blueprint"], project_id)
    booking = next(s for s in blueprint["sections"] if s["section_type"] == "booking")
    decision = h.deps.store.load(status.refs["final_decision_package"], project_id)
    assert blueprint["selection"]["final_decision_ref"] == status.refs["final_decision_package"]
    assert any(booking["section_id"] in d["related_refs"] for d in decision["human_decisions_required"])

    # un appel pour le seul élément non mappé par les règles, + la réparation unique (capacité interdite)
    mapper_calls = [c for c in h.llm.calls if c["role"] == "sync_mapper"]
    assert [c["repair"] for c in mapper_calls] == [False, True]
    assert booking["section_id"] in calls[0] and "Chambres" not in calls[0]
    assert "cap_content_delete_section" not in calls[0]  # le prompt ne montre que l'exécutable

    plan = h.deps.store.load(status.refs["goodbarber_sync_plan"], project_id)
    assert plan["status"] == "awaiting_approval" and validate("goodbarber-sync-plan", plan) == []
    mapping = next(m for m in plan["mappings"] if m["blueprint_element"] == booking["section_id"])
    assert mapping["decided_by"] == "agent"
    assert [r["capability_id"] for r in plan["rejected_proposals"]] == ["cap_content_delete_section"]
    assert any(o["target_element"] == booking["section_id"] for o in plan["operations"])
    assert plan["diff"]["summary"]["create"] >= 4 and plan["diff"]["summary"]["manual"] >= 1
    events = [e for e in h.events(status.run_id) if e["node"] == "sync_planner"]
    assert any(e["type"] == "decision_explained" and "Dry-run GoodBarber" in e["message"] for e in events)
    assert h.gb.writes == []  # aucune écriture avant approbation
