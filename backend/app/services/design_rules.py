"""Règles de design mécaniques (ADR-078) appliquées au blueprint après l'architecte.

Seuils : config/design_rules.json. L'IA choisit le design (agent_prompts/app_architect.md) ; ces règles
corrigent seulement ce qu'une app de qualité ne ferait pas (carrousel sans photos, fiche visuelle sans image,
formes contraires à la charte, défilement trop rapide). Chaque correction est renvoyée en avertissement.
"""

from __future__ import annotations

from typing import Any

from app.core.config import get_settings


def _images(section: dict[str, Any], contents: dict[str, dict[str, Any]]) -> int:
    refs = list(section.get("asset_refs") or [])
    for cid in section.get("content_refs") or []:
        refs += (contents.get(cid) or {}).get("asset_refs") or []
    return len(dict.fromkeys(refs))


def apply_design_rules(blueprint: dict[str, Any], contents: dict[str, dict[str, Any]]) -> list[str]:
    """Corrige le blueprint sur place (bloc `design`, `detail_style`) ; retourne les corrections faites."""
    rules = get_settings().config["design_rules"]
    warnings: list[str] = []
    sections = {s["section_id"]: s for s in blueprint["sections"]}

    # Fiche visuelle sans image : rien à montrer en grand
    for section in blueprint["sections"]:
        if (
            section.get("detail_style") == "visual"
            and _images(section, contents) < rules["detail"]["visual_min_images"]
        ):
            section["detail_style"] = "classic"
            warnings.append(
                f"Design : fiche « {section['title']} » en classique (aucune image à mettre en avant)"
            )

    nav = blueprint.get("navigation") or {}
    items = nav.get("items") or []
    if nav.get("pattern") == "tab_bar" and len(items) > rules["navigation"]["max_tab_items"]:
        nav["pattern"] = "tab_bar_with_more"
        warnings.append(
            f"Design : {len(items)} onglets > {rules['navigation']['max_tab_items']} : onglet « Plus » ajouté"
        )
    long_labels = [i["label"] for i in items if len(i["label"]) > rules["navigation"]["max_label_chars"]]
    if long_labels:
        warnings.append("Design : libellés d'onglet trop longs : " + ", ".join(long_labels))

    design = blueprint.get("design")
    if not design:
        return warnings

    # La charte prime : forme des boutons et miniatures = coins mesurés sur le site
    shape = rules["corner_to_shape"].get(blueprint["theme"].get("corner_style") or "unknown")
    if shape:
        for key in ("button_shape", "thumbnail_shape"):
            if design[key] != shape:
                warnings.append(f"Design : {key} {design[key]} → {shape} (coins de la charte)")
                design[key] = shape

    hero = design.get("home_hero")
    if hero:
        cfg = rules["hero"]
        highlights = (blueprint.get("home") or {}).get("highlight_section_refs") or []
        first = sections.get(highlights[0]) if highlights else None
        photos = _images(first, contents) if first else 0
        if hero["style"] == "carousel" and photos < cfg["carousel_min_images"]:
            hero.update({"style": "cards", "autoplay_seconds": None, "fullscreen": False})
            warnings.append(
                f"Design : carrousel d'accueil remplacé par des cartes ({photos} photo(s) < "
                f"{cfg['carousel_min_images']})"
            )
        if hero["style"] != "carousel":
            hero["fullscreen"] = False
            hero["autoplay_seconds"] = None
        elif hero.get("autoplay_seconds"):
            clamped = min(
                max(hero["autoplay_seconds"], cfg["autoplay_min_seconds"]), cfg["autoplay_max_seconds"]
            )
            if clamped != hero["autoplay_seconds"]:
                warnings.append(f"Design : défilement {hero['autoplay_seconds']} s → {clamped} s")
                hero["autoplay_seconds"] = clamped
    return warnings
