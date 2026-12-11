"""ADR-085 — corrections mécaniques du blueprint issues de l'audit des prompts de design."""

from __future__ import annotations

import copy
import json
from typing import Any

from app.contracts.schema_registry import validate
from app.services.blueprint_builder import _cta, _headline_origin
from app.services.brand_minimal import describe_theme
from app.services.design_rules import apply_design_rules
from app.services.section_rules import apply_section_rules
from tests.goodbarber.conftest import blueprint, example

SECTIONS = [
    {"section_id": "sec_rooms", "section_type": "rooms_accommodation", "title": "Chambres"},
    {"section_id": "sec_contact", "section_type": "contact", "title": "Contact"},
    {"section_id": "sec_map", "section_type": "map_locations", "title": "Accès"},
]


# --- Bouton d'action de l'accueil -------------------------------------------------------------------


def test_cta_keeps_section_key_and_https_url():
    warnings: list[str] = []
    ids = {"s1": "sec_rooms"}
    assert _cta({"label": "Voir", "target": "s1"}, ids, SECTIONS, warnings) == {
        "label": "Voir",
        "target": "sec_rooms",
    }
    url = "https://exemple.fr/reserver"
    assert _cta({"label": "Réserver", "target": url}, ids, SECTIONS, warnings)["target"] == url
    assert warnings == []


def test_cta_phone_link_goes_to_contact_section_with_warning():
    warnings: list[str] = []
    cta = _cta({"label": "Nous appeler", "target": "tel:+33495000000"}, {}, SECTIONS, warnings)
    assert cta == {"label": "Nous appeler", "target": "sec_contact"}
    assert len(warnings) == 1 and "Contact" in warnings[0]


def test_cta_map_link_prefers_map_section():
    warnings: list[str] = []
    cta = _cta({"label": "Venir", "target": "geo:41.9,8.7"}, {}, SECTIONS, warnings)
    assert cta["target"] == "sec_map"


def test_cta_unusable_target_is_dropped_with_warning_never_silently():
    warnings: list[str] = []
    assert _cta({"label": "Réserver", "target": "s99"}, {}, SECTIONS, warnings) is None
    assert len(warnings) == 1 and "retiré" in warnings[0]
    warnings.clear()
    assert _cta({"label": "Appeler", "target": "tel:+33"}, {}, SECTIONS[:1], warnings) is None
    assert "aucune rubrique" in warnings[0]


# --- Accroche « existing » vérifiée ----------------------------------------------------------------


def test_existing_headline_found_verbatim_is_kept():
    warnings: list[str] = []
    sources = ["Bienvenue ! Tous les soleils de  Méditerranée à bord."]
    assert _headline_origin("Tous les soleils de Méditerranée", "existing", sources, warnings) == "existing"
    assert _headline_origin("L’hôtel du golfe", "existing", ["L'hôtel du golfe"], warnings) == "existing"
    assert warnings == []


def test_existing_headline_not_in_sources_becomes_adapted():
    warnings: list[str] = []
    origin = _headline_origin("L'actualité à portée de main", "existing", ["Corse Matin"], warnings)
    assert origin == "adapted" and len(warnings) == 1


def test_headline_origin_untouched_without_sources_or_when_not_existing():
    assert _headline_origin("Texte", "existing", None, []) == "existing"
    assert _headline_origin("Texte", "generated_proposal", [], []) == "generated_proposal"


# --- Libellés réservés --------------------------------------------------------------------------------


def test_reserved_tab_and_section_title_are_renamed():
    bp = copy.deepcopy(blueprint())
    contact = next(s for s in bp["sections"] if s["section_type"] == "contact")
    contact["title"] = "Plus"
    item = next(i for i in bp["navigation"]["items"] if i["section_ref"] == contact["section_id"])
    item["label"] = "Plus"
    warnings = apply_design_rules(bp, {})
    assert contact["title"] == "Contact" and item["label"] == "Contact"
    assert sum("réservé" in w for w in warnings) == 2
    assert validate("app-blueprint", bp) == []


def test_reserved_label_with_valid_title_takes_the_title():
    bp = copy.deepcopy(blueprint())
    item = next(i for i in bp["navigation"]["items"] if i["section_ref"] == "sec_rooms")
    item["label"] = "Divers"
    apply_design_rules(bp, {})
    assert item["label"] == "Chambres"


def test_menu_is_allowed_for_a_restaurant_menu():
    bp = copy.deepcopy(blueprint())
    rooms = next(s for s in bp["sections"] if s["section_id"] == "sec_rooms")
    rooms["section_type"], rooms["title"] = "menu", "Menu"
    item = next(i for i in bp["navigation"]["items"] if i["section_ref"] == "sec_rooms")
    item["label"] = "Menu"
    apply_design_rules(bp, {})
    assert (rooms["title"], item["label"]) == ("Menu", "Menu")


# --- Plafond de rubriques après les ajouts automatiques ----------------------------------------------


def _photos(n: int) -> list[dict[str, Any]]:
    return [
        {
            "asset_id": f"asset_p{i}",
            "asset_type": "photo",
            "reuse_status": "owned_by_entity_presumed",
            "source_url": f"https://exemple.fr/p{i}.jpg",
            "detected_metadata": {"width": 1200, "height": 800},
        }
        for i in range(n)
    ]


def test_added_sections_never_exceed_the_cap_contact_before_gallery():
    bp = copy.deepcopy(blueprint())
    bp["sections"] = [s for s in bp["sections"] if s["section_type"] != "contact"]
    bp["navigation"]["items"] = [
        i for i in bp["navigation"]["items"] if i["section_ref"] in {s["section_id"] for s in bp["sections"]}
    ]
    contents = {"cnt_contact": {"content_id": "cnt_contact", "content_type": "contact", "asset_refs": []}}
    current = sum(1 for s in bp["sections"] if s["section_type"] != "home")
    warnings = apply_section_rules(bp, contents, _photos(8), max_sections=current + 1)
    types = [s["section_type"] for s in bp["sections"]]
    assert "contact" in types and "gallery" not in types
    assert any("non ajoutée" in w and "Galerie" in w for w in warnings)


def test_no_cap_keeps_previous_behaviour():
    bp = copy.deepcopy(blueprint())
    apply_section_rules(bp, {}, _photos(8))
    assert any(s["section_type"] == "gallery" for s in bp["sections"])


# --- Style de la charte transmis à l'architecte ---------------------------------------------------


def test_describe_theme_includes_brand_style():
    brand = example("brand-design")
    described = json.loads(describe_theme(brand))
    theme = brand["mobile_theme"]
    assert described["corner_style"] == (theme.get("corner_style") or "unknown")
    assert described["style_keywords"] == theme["style_keywords"]
    assert "photo_style" in described
