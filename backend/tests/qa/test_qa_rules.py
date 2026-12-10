"""QA P12 : règles déterministes, Application Readiness Score et sous-scores par axe (ADR-068).

Base : les exemples valides du kit (fixture fictive « Hôtel Les Jardins du Golfe »), cohérents entre eux.
"""

from __future__ import annotations

import copy

import pytest

from app.contracts.schema_registry import validate
from app.services.qa_rules import run_qa, score
from tests.kit_helpers import example_path, load_json

AXES = ["visual_identity", "section_structure", "content_quality", "information_reliability", "navigation"]


def _fact(fact_id: str, family: str, **extra):
    fact = copy.deepcopy(load_json(example_path("knowledge-fact")))
    fact.update(fact_id=fact_id, family=family, **extra)
    return fact


@pytest.fixture
def kit():
    facts = [
        _fact("fact_name", "identity"),
        _fact("fact_phone", "contact"),
        _fact("fact_family_rooms", "offerings"),
        _fact("fact_price_family", "pricing"),
        _fact("fact_hours", "opening_hours"),
    ]
    plan = load_json(example_path("goodbarber-sync-plan"))
    plan["mappings"] = [
        {
            "blueprint_element": sid,
            "mapping_status": "direct",
            "capability_refs": [],
            "rationale": "règle",
            "decided_by": "rule",
        }
        for sid in ("sec_rooms", "sec_contact")
    ] + [
        {
            "blueprint_element": "sec_discover",
            "mapping_status": "manual_required",
            "capability_refs": [],
            "rationale": "open data",
            "decided_by": "rule",
        }
    ]
    return {
        "blueprint": load_json(example_path("app-blueprint")),
        "plan": plan,
        "brand": load_json(example_path("brand-design")),
        "content_package": load_json(example_path("content-package")),
        "facts": facts,
        "assets": load_json(example_path("asset-inventory"))["assets"],
        "sources": load_json(example_path("source-registry"))["sources"],
    }


def _run(kit, **override):
    args = {**kit, **override}
    return run_qa(
        project_id="prj_demo",
        run_id="run_demo1",
        blueprint=args["blueprint"],
        blueprint_ref="app_blueprint:v1" if args["blueprint"] else None,
        plan=args["plan"],
        plan_ref="goodbarber_sync_plan:v1" if args["plan"] else None,
        brand=args["brand"],
        content_package=args["content_package"],
        facts=args["facts"],
        assets=args["assets"],
        sources=args["sources"],
        coverage={
            "sources": 2,
            "documents": 2,
            "facts": len(args["facts"]),
            "assets": 2,
            "unprocessed_items": 0,
        },
        preview={"screenshot_paths": ["data/shot.png"]},
        cost_spent=args.get("cost_spent", 0.4),
        cost_limit=3.0,
    )


def _check(report, check_id):
    return next(c for c in report["checks"] if c["check_id"] == check_id)


def _axis(report, axis_id):
    return next(a for a in report["axis_scores"] if a["axis_id"] == axis_id)


def test_report_has_five_axes_and_is_valid(kit):
    report = _run(kit)
    assert validate("qa-report", report) == []
    assert [a["axis_id"] for a in report["axis_scores"]] == AXES
    assert [a["label"] for a in report["axis_scores"]] == [
        "Identité visuelle",
        "Structure des rubriques",
        "Qualité des contenus",
        "Fiabilité des informations",
        "Navigation",
    ]
    assert all(a["score"] is not None and a["checks_run"] > 0 for a in report["axis_scores"])
    assert 0 < report["readiness_score"] <= 100


def test_good_fixture_scores_high_with_only_soft_warnings(kit):
    report = _run(kit)
    failed = [c["check_id"] for c in report["checks"] if c["status"] == "failed"]
    assert failed == []
    assert report["overall_status"] == "passed"  # 1 contenu généré sur 3 (≤ 50 %), signalé et à valider
    assert _check(report, "content.generated_share")["related_refs"] == ["cnt_welcome"]
    assert _axis(report, "navigation")["score"] == 100
    assert _axis(report, "information_reliability")["score"] == 100
    assert _check(report, "content.generated_flagged_and_in_review")["status"] == "passed"
    assert _check(report, "brand.contrast_aa")["status"] == "passed"
    # text_on_primary « generated_proposal » n'est pas la couleur primaire : primaire observée
    assert _check(report, "brand.colors_observed")["status"] == "passed"
    # l'accueil vient du template : pas exigé dans le mapping ; sec_discover manuel prévu à la checklist
    assert _check(report, "gb.all_sections_mapped_or_manual")["status"] == "passed"


def test_score_formula_uses_weights_and_half_warning():
    checks = [
        {"check_id": "a", "severity": "critical", "status": "passed"},  # 5 / 5
        {"check_id": "b", "severity": "high", "status": "warning"},  # 1,5 / 3
        {"check_id": "c", "severity": "low", "status": "failed"},  # 0 / 1
        {"check_id": "d", "severity": "high", "status": "not_run"},  # exclu
    ]
    assert score(checks) == round(100 * 6.5 / 9, 1)
    assert score([{"check_id": "x", "severity": "low", "status": "not_run"}]) is None


def test_visual_identity_drops_without_logo_and_with_bad_contrast(kit):
    kit["brand"]["logos"].update(status="not_found", primary_logo_ref=None)
    kit["blueprint"]["theme"]["colors"]["text_on_primary"] = "#2A6A57"  # presque la primaire
    report = _run(kit)
    assert _check(report, "brand.logo_present")["status"] == "failed"
    assert _check(report, "brand.contrast_aa")["status"] == "failed"
    assert _check(report, "brand.theme_matches_brand")["status"] == "warning"
    assert _axis(report, "visual_identity")["score"] < 50


def test_generated_primary_color_fails_colors_observed(kit):
    kit["brand"]["mobile_theme"]["colors"]["primary"].update(
        origin="generated_proposal", reason="rien mesuré"
    )
    assert _check(_run(kit), "brand.colors_observed")["status"] == "failed"


def test_section_structure_flags_empty_and_unsupported_sections(kit):
    kit["blueprint"]["sections"][2]["data_source"] = {"kind": "none"}
    kit["plan"]["mappings"][0]["mapping_status"] = "unsupported"
    report = _run(kit)
    assert _check(report, "content.no_empty_section")["related_refs"] == ["sec_discover"]
    assert _check(report, "content.no_empty_section")["status"] == "failed"
    assert _check(report, "gb.all_sections_mapped_or_manual")["status"] == "failed"
    assert report["overall_status"] == "failed"
    assert _axis(report, "section_structure")["score"] < 70


def test_too_many_sections_and_duplicate_titles(kit):
    base = kit["blueprint"]["sections"][3]
    for i in range(7):
        extra = copy.deepcopy(base)
        extra["section_id"] = f"sec_extra{i}"
        kit["blueprint"]["sections"].append(extra)
    report = _run(kit)
    assert _check(report, "structure.section_count")["status"] == "warning"
    assert _check(report, "structure.unique_section_titles")["status"] == "warning"
    assert _check(report, "nav.sections_reachable")["status"] == "warning"  # rubriques ajoutées hors menu


def test_content_quality_rights_and_unflagged_generated(kit):
    kit["assets"][1]["reuse_status"] = "not_reusable"  # asset_hero utilisé par l'accueil
    # rubrique d'accueil qui affiche un contenu généré sans le déclarer
    kit["blueprint"]["sections"][0]["contains_generated_content"] = False
    report = _run(kit)
    assert _check(report, "assets.no_unknown_rights_published")["status"] == "failed"
    assert _check(report, "content.generated_flagged_and_in_review")["status"] == "failed"
    assert report["coverage_summary"]["assets_unknown_rights_used"] == 1


def test_reliability_unverified_quote_disputed_fact_and_gaps(kit):
    kit["facts"][1]["evidence"][0]["quote_verified"] = False
    kit["facts"][2]["verification_status"] = "disputed"
    kit["facts"] = [
        f for f in kit["facts"] if f["family"] not in ("opening_hours", "pricing", "offerings")
    ] + [kit["facts"][2]]
    kit["blueprint"]["sections"][1]["fact_refs"].append("fact_ghost")
    report = _run(kit)
    assert _check(report, "prov.observed_have_verified_quote")["related_refs"] == ["fact_phone"]
    assert _check(report, "prov.refs_resolve")["status"] == "failed"
    assert "fact_family_rooms" in _check(report, "prov.no_disputed_facts_used")["related_refs"]
    gaps = _check(report, "coverage.key_families_found")
    assert gaps["status"] == "warning" and gaps["related_refs"] == ["opening_hours"]
    assert _axis(report, "information_reliability")["score"] < 50


def test_navigation_rules(kit):
    nav = kit["blueprint"]["navigation"]
    nav["items"][1]["label"] = "Nos chambres familiales"
    nav["items"][1]["section_ref"] = "sec_unknown"
    nav["items"] += [
        {"label": f"Onglet {i}", "section_ref": "sec_contact", "order": 5 + i, "icon_keyword": "x"}
        for i in range(2)
    ]
    report = _run(kit)
    assert _check(report, "nav.items_point_to_existing_sections")["status"] == "failed"
    assert _check(report, "nav.pattern_fits_items")["status"] == "failed"  # 6 onglets en tab_bar
    assert _check(report, "nav.label_length")["status"] == "warning"
    assert _axis(report, "navigation")["score"] < 40


def test_without_blueprint_axes_are_not_computed_but_reliability_is(kit):
    report = _run(kit, blueprint=None, plan=None, content_package=None)
    assert validate("qa-report", report) == []
    assert _axis(report, "navigation")["score"] is None
    assert _axis(report, "section_structure")["score"] is None
    assert _axis(report, "information_reliability")["score"] is not None  # faits et couverture


def test_recommended_actions_come_from_config_and_checklist(kit):
    kit["blueprint"]["navigation"]["items"][0]["label"] = "Accueil de l'hôtel"
    report = _run(kit)
    assert "Raccourcir les libellés de navigation (14 caractères au plus)." in report["recommended_actions"]
    assert kit["plan"]["manual_checklist"][0]["task"] in report["recommended_actions"]


def test_budget_exceeded_fails_cost_check(kit):
    report = _run(kit, cost_spent=5.0)
    assert _check(report, "cost.within_budget")["status"] == "failed"
