"""P09 — blueprint, mapping par règles, agent sync_mapper vérifié, diff contre l'état distant du spike."""

from __future__ import annotations

import copy
import json
from typing import Any

from app.contracts.schema_registry import validate
from app.services.sync_planner import CATEGORY_MARKER, SyncPlanner, flatten_values
from tests.goodbarber.conftest import PROJECT_ID, Env, blueprint, contents, example


async def _remote(env: Env) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    ctx = env.ctx("sync_planner")
    values = {
        f: flatten_values(await env.gb.get_values(f, ctx))
        for f in ("colors.apply_palette", "preview_icon.update_name", "general.update_design")
    }
    return await env.gb.list_sections(ctx), values


async def _draft(env: Env, bp: dict[str, Any] | None = None):  # noqa: ANN202
    sections, values = await _remote(env)
    return SyncPlanner(env.registry).build(
        project_id=PROJECT_ID,
        version=1,
        blueprint=bp or blueprint(),
        blueprint_ref="app_blueprint:v1",
        registry_ref="goodbarber_capabilities:v1",
        contents=contents(),
        remote_sections=sections,
        snapshot_path=None,
        remote_values=values,
    )


def _agent(operations: list[dict[str, Any]], status: str = "approximate") -> dict[str, Any]:
    return {
        "mappings": [
            {
                "blueprint_element": "sec_booking",
                "mapping_status": status,
                "capability_ids": ["cap_content_add_section"],
                "chosen_alternative": "rubrique articles « Réserver »",
                "rationale": "Pas d'extension de réservation automatisable : rubrique d'information",
            }
        ],
        "operations": operations,
        "manual_checklist": [
            {
                "task": "Installer l'extension de réservation",
                "reason": "compte du prestataire requis",
                "blueprint_element": "sec_booking",
            }
        ],
    }


def _op(order: int, cap: str, target: str, args: dict[str, Any], deps: list[int] | None = None) -> dict:
    return {
        "order": order,
        "capability_id": cap,
        "target_element": target,
        "arguments_json": json.dumps(args, ensure_ascii=False),
        "depends_on_orders": deps or [],
        "expected_effect": f"effet {order}",
    }


SECTION = {"type": "GBModuleTypeArticle", "title": "Réserver", "published": True}
ARTICLE = {
    "type": "article",
    "title": "Comment réserver",
    "category_ids": [{CATEGORY_MARKER: "sec_booking"}],
    "status": "draft",
}


# -- blueprint ----------------------------------------------------------------------


def test_blueprint_with_goodbarber_tool_name_is_invalid():
    bp = example("app-blueprint")
    with_tool = copy.deepcopy(bp)
    with_tool["sections"][1]["tool_name"] = "content.add_section"
    assert validate("app-blueprint", with_tool)
    with_component = copy.deepcopy(bp)
    with_component["sections"][1]["section_type"] = "GBModuleTypeArticle"
    assert validate("app-blueprint", with_component)
    assert validate("app-blueprint", bp) == []


# -- règles ----------------------------------------------------------------------


async def test_unsupported_section_uses_realizable_fallback(env: Env):
    bp = blueprint()
    bp["sections"][-1]["fallback_section_types"] = ["other", "news"]
    plan = SyncPlanner(env.registry).finalize(await _draft(env, bp))
    mapping = next(m for m in plan["mappings"] if m["blueprint_element"] == "sec_booking")
    assert mapping["mapping_status"] == "approximate" and mapping["chosen_alternative"] == "news"
    op = next(o for o in plan["operations"] if o["target_element"] == "sec_booking")
    assert op["arguments"]["type"] == "GBModuleTypeArticle" and op["arguments_valid"]
    assert plan["status"] == "awaiting_approval"


async def test_unsupported_section_without_fallback_is_manual_and_sent_to_agent(env: Env):
    draft = await _draft(env)
    assert [p.element for p in draft.pending] == ["sec_booking"]
    plan = SyncPlanner(env.registry).finalize(draft)
    mapping = next(m for m in plan["mappings"] if m["blueprint_element"] == "sec_booking")
    assert mapping["mapping_status"] == "manual_required" and mapping["decided_by"] == "rule"
    assert not [o for o in plan["operations"] if o["target_element"] == "sec_booking"]
    assert any(c["task"] == "Créer à la main la rubrique « Réserver »" for c in plan["manual_checklist"])


# -- agent sync_mapper ----------------------------------------------------------------------


async def test_agent_proposal_is_validated_then_accepted(env: Env):
    planner = SyncPlanner(env.registry)
    draft = await _draft(env)
    planner.merge_agent(
        draft,
        _agent(
            [
                _op(1, "cap_content_add_section", "sec_booking", SECTION),
                _op(2, "cap_mcp_content_add", "sec_booking:1", ARTICLE, deps=[1]),
            ]
        ),
    )
    plan = planner.finalize(draft)
    section, article = [o for o in plan["operations"] if o["target_element"].startswith("sec_booking")]
    assert section["tool_name"] == "content.add_section" and section["arguments_valid"]
    # le marqueur désigne la rubrique du blueprint ; le service le traduit vers l'opération qui la crée
    assert article["arguments"]["category_ids"] == [{CATEGORY_MARKER: section["op_id"]}]
    assert article["depends_on"] == [section["op_id"]] and article["arguments"]["status"] == "draft"
    mapping = next(m for m in plan["mappings"] if m["blueprint_element"] == "sec_booking")
    assert mapping["decided_by"] == "agent" and mapping["mapping_status"] == "approximate"
    tasks = [c["task"] for c in plan["manual_checklist"] if c["blueprint_element"] == "sec_booking"]
    assert tasks == ["Installer l'extension de réservation"]
    assert plan["rejected_proposals"] == [] and plan["status"] == "awaiting_approval"
    assert validate("goodbarber-sync-plan", plan) == []


async def test_invalid_arguments_are_rejected_never_fixed(env: Env):
    planner = SyncPlanner(env.registry)
    draft = await _draft(env)
    before = len(draft.plan["operations"])
    planner.merge_agent(
        draft,
        _agent([_op(1, "cap_content_add_section", "sec_booking", {**SECTION, "colour": "red"})]),
    )
    plan = planner.finalize(draft)
    assert len(plan["operations"]) == before
    assert "arguments invalides" in plan["rejected_proposals"][0]["reason"]
    mapping = next(m for m in plan["mappings"] if m["blueprint_element"] == "sec_booking")
    assert mapping["mapping_status"] == "manual_required" and "rejetées" in mapping["rationale"]
    assert any(c["task"].startswith("Créer à la main") for c in plan["manual_checklist"])
    assert plan["status"] == "awaiting_approval"  # un rejet ne bloque pas le reste du plan


async def test_forbidden_proposals_are_rejected(env: Env):
    planner = SyncPlanner(env.registry)
    draft = await _draft(env)
    before = len(draft.plan["operations"])
    planner.merge_agent(
        draft,
        _agent(
            [
                _op(1, "cap_invented_booking", "sec_booking", {}),
                _op(2, "cap_content_delete_section", "sec_booking", {"section_id": 1}),
                _op(3, "cap_mcp_content_get", "sec_booking", {"type": "section"}),
                _op(4, "cap_content_add_section", "sec_rooms", {**SECTION, "title": "Doublon"}),
                _op(5, "cap_content_add_section", "sec_booking", {**SECTION, "source.api_key": "x"}),
                _op(6, "cap_content_add_section", "sec_booking", SECTION),
                _op(7, "cap_mcp_content_add", "sec_booking:1", {**ARTICLE, "status": "published"}, [6]),
                _op(8, "cap_mcp_content_add", "sec_booking:2", {**ARTICLE, "category_ids": [17078556]}, [6]),
                _op(9, "cap_mcp_content_add", "sec_booking:3", ARTICLE, deps=[42]),
                {**_op(10, "cap_content_add_section", "sec_booking", SECTION), "arguments_json": "{oups"},
            ]
        ),
    )
    plan = planner.finalize(draft)
    reasons = [r["reason"] for r in plan["rejected_proposals"]]
    assert len(reasons) == 9, reasons
    assert "capacité absente du registre" in reasons[0]
    assert "non autorisée" in reasons[1]
    assert "non relisible" in reasons[2]
    assert "non soumis à l'agent" in reasons[3]
    assert "secret" in reasons[4]
    assert "publication interdite" in reasons[5]
    assert "aucun identifiant GoodBarber" in reasons[6]
    assert "dépendance" in reasons[7]
    assert "JSON valide" in reasons[8]
    assert len(plan["operations"]) == before + 1  # seule la rubrique valide (ordre 6) est retenue


async def test_existing_remote_section_is_not_recreated_by_the_agent(env: Env):
    planner = SyncPlanner(env.registry)
    draft = await _draft(env)
    before = len(draft.plan["operations"])
    blog = {"type": "GBModuleTypeArticle", "title": "Blog", "published": True}  # présent sur testhackaton
    planner.merge_agent(draft, _agent([_op(1, "cap_content_add_section", "sec_booking", blog)]))
    plan = planner.finalize(draft)
    assert len(plan["operations"]) == before
    assert plan["remote_id_map"]["sec_booking"] == "79733656"
    assert "déjà présente" in plan["rejected_proposals"][0]["reason"]


# -- diff ----------------------------------------------------------------------


async def test_readable_diff_against_spike_snapshot(env: Env):
    bp = blueprint()
    bp["app_identity"]["name"] = "testhackaton"  # nom identique à l'app relue : inchangé
    bp["sections"][1]["title"] = "Blog"  # Chambres → « Blog » : rubrique articles déjà présente
    bp["sections"][1]["section_type"] = "news"
    same_colors = SyncPlanner(env.registry).finalize(await _draft(env, copy.deepcopy(bp)))
    palette_entry = next(
        e for e in same_colors["diff"]["entries"] if e["blueprint_element"] == "theme.colors"
    )
    # header et couleur principale = palette relue au spike ; fond, boutons et menu (ADR-080) à écrire
    assert palette_entry["change"] == "update"
    assert "header.background_color = #1F5E4B" in (palette_entry["before"] or "")
    assert "app.background_color" in palette_entry["after"]
    bp["theme"]["colors"]["primary"] = "#C0392B"
    plan = SyncPlanner(env.registry).finalize(await _draft(env, bp))
    diff = plan["diff"]
    by = {}
    for e in diff["entries"]:
        by.setdefault((e["blueprint_element"], e["change"]), e)
    assert ("app_identity.name", "unchanged") in by and ("app_identity.header_title", "unchanged") in by
    palette = by[("theme.colors", "update")]
    assert "header.background_color = #1F5E4B" in palette["before"]  # valeur réelle relue au spike
    assert ("sec_rooms", "unchanged") in by  # Blog existe déjà : non recréé
    assert ("sec_contact", "create") in by and ("sec_booking", "manual") in by
    assert ("theme.fonts", "update") in by  # polices du blueprint ≠ Work Sans relue : mise à jour (ADR-075)
    assert diff["summary"] == {
        k: sum(e["change"] == k for e in diff["entries"]) for k in ("create", "update", "unchanged", "manual")
    }
    assert validate("goodbarber-sync-plan", plan) == []
