"""ADR-078 — règles de design mécaniques appliquées au blueprint après l'architecte."""

from __future__ import annotations

import copy
from typing import Any

from app.contracts.schema_registry import validate
from app.services.design_rules import apply_design_rules
from tests.goodbarber.conftest import blueprint


def _bp(**design: Any) -> dict[str, Any]:
    bp = copy.deepcopy(blueprint())
    bp["design"].update(design)
    return bp


def test_carousel_without_enough_photos_becomes_cards():
    bp = _bp()
    first = next(s for s in bp["sections"] if s["section_id"] == bp["home"]["highlight_section_refs"][0])
    first["asset_refs"], first["content_refs"] = ["asset_hero"], []
    warnings = apply_design_rules(bp, {})
    assert bp["design"]["home_hero"] == {
        "style": "cards", "autoplay_seconds": None, "fullscreen": False, "image_effect": "gradient",
    }  # fmt: skip
    assert any("carrousel" in w for w in warnings)
    assert validate("app-blueprint", {**bp, "sections": blueprint()["sections"]}) == []


def test_carousel_with_photos_is_kept_and_autoplay_clamped():
    bp = _bp()
    bp["design"]["home_hero"]["autoplay_seconds"] = 10
    first = next(s for s in bp["sections"] if s["section_id"] == bp["home"]["highlight_section_refs"][0])
    first["asset_refs"] = ["a1", "a2", "a3"]
    apply_design_rules(bp, {})
    assert bp["design"]["home_hero"]["style"] == "carousel"
    assert bp["design"]["home_hero"]["autoplay_seconds"] == 6


def test_visual_detail_needs_an_image_and_shapes_follow_the_brand():
    bp = _bp(button_shape="sharp", thumbnail_shape="sharp")
    bp["theme"]["corner_style"] = "pill"
    for s in bp["sections"]:
        s["detail_style"], s["asset_refs"], s["content_refs"] = "visual", [], []
    apply_design_rules(bp, {})
    assert {s["detail_style"] for s in bp["sections"]} == {"classic"}
    assert (bp["design"]["button_shape"], bp["design"]["thumbnail_shape"]) == ("round", "round")


def test_too_many_tabs_get_a_more_tab():
    bp = _bp()
    bp["navigation"]["pattern"] = "tab_bar"
    item = bp["navigation"]["items"][0]
    bp["navigation"]["items"] = [{**item, "order": n} for n in range(1, 8)]
    apply_design_rules(bp, {})
    assert bp["navigation"]["pattern"] == "tab_bar_with_more"
