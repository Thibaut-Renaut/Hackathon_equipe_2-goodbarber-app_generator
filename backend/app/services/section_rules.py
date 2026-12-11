"""Règles de rubriques mécaniques (ADR-080), appliquées au blueprint après l'architecte.

But : une app complète et sans rubrique maigre, à partir des contenus et médias réels.
- les rubriques de même type « à petites fiches » (FAQ, avis…) sont regroupées en une seule ;
- une galerie est ajoutée s'il y a assez de photos publiables et aucune galerie ;
- une page À propos / Contact est ajoutée si un contenu de ce type existe sans rubrique.
Seuils : config/design_rules.json → `sections`. Chaque ajout ou fusion est renvoyé en avertissement.
"""

from __future__ import annotations

from typing import Any

from app.core.config import get_settings
from app.core.ids import new_id

# Droits présumés ou établis (même liste que le SyncPlanner) : jamais restricted / unknown
PUBLISHABLE_REUSE = {"licensed", "open_license", "permission_confirmed", "owned_by_entity_presumed"}


def _new_section(
    section_type: str, title: str, purpose: str, *, priority: int, kind: str, content_refs: list[str],
    asset_refs: list[str], layout: str, rationale: str,
) -> dict[str, Any]:  # fmt: skip
    return {
        "section_id": new_id("sec"),
        "section_type": section_type,
        "title": title,
        "purpose": purpose,
        "layout_hint": layout,
        "detail_style": "visual" if asset_refs else "classic",
        "data_source": {"kind": kind, "url": None, "open_data_source_ref": None},
        "content_refs": content_refs,
        "asset_refs": asset_refs,
        "feature_refs": [],
        "fact_refs": [],
        "priority": priority,
        "rationale": rationale,
        "contains_generated_content": False,
        "fallback_section_types": [],
    }


def _photos(assets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    def area(a: dict[str, Any]) -> int:
        meta = a.get("detected_metadata") or {}
        return int(meta.get("width") or 0) * int(meta.get("height") or 0)

    photos = [
        a
        for a in assets
        if a.get("asset_type") == "photo"
        and a.get("reuse_status") in PUBLISHABLE_REUSE
        and not (a.get("detected_metadata") or {}).get("is_vector")
        and str(a.get("source_url") or "").startswith("https://")
    ]
    return sorted(photos, key=area, reverse=True)


def apply_section_rules(
    blueprint: dict[str, Any],
    contents: dict[str, dict[str, Any]],
    assets: list[dict[str, Any]],
    max_sections: int | None = None,
) -> list[str]:
    """`max_sections` (rubriques hors accueil, ADR-085) : les rubriques ajoutées ne font jamais dépasser ce
    total ; Contact puis À propos passent avant la Galerie."""
    cfg = get_settings().config["design_rules"]["sections"]
    warnings: list[str] = []
    sections: list[dict[str, Any]] = blueprint["sections"]
    remap: dict[str, str] = {}

    # 1. Fusion des rubriques de même type à petites fiches (une seule FAQ, pas trois)
    for section_type in cfg["merge_types"]:
        group = [s for s in sections if s["section_type"] == section_type]
        if len(group) < 2:
            continue
        keep = group[0]
        for other in group[1:]:
            for key in ("content_refs", "asset_refs", "fact_refs", "feature_refs"):
                keep[key] = list(dict.fromkeys([*(keep.get(key) or []), *(other.get(key) or [])]))
            remap[other["section_id"]] = keep["section_id"]
        keep["title"] = cfg["merge_titles"].get(section_type, keep["title"])
        warnings.append(
            f"Rubriques : {len(group)} rubriques {section_type} regroupées en « {keep['title']} »"
        )
    if remap:
        sections[:] = [s for s in sections if s["section_id"] not in remap]

    priority = max([s["priority"] for s in sections] or [1]) + 1
    added: list[dict[str, Any]] = []

    # 2. Galerie si beaucoup de photos et aucune galerie
    photos = _photos(assets)
    if not any(s["section_type"] == "gallery" for s in sections) and len(photos) >= cfg["gallery_min_photos"]:
        added.append(
            _new_section(
                "gallery", cfg["titles"]["gallery"], "Montrer les lieux, produits et ambiances en images",
                priority=priority, kind="none", content_refs=[],
                asset_refs=[a["asset_id"] for a in photos[: cfg["gallery_max_photos"]]], layout="grid",
                rationale=f"Règle : {len(photos)} photos publiables sur le site, pas de galerie proposée",
            )
        )  # fmt: skip

    # 3. À propos / Contact : contenu de ce type présent mais sans rubrique
    referenced = {c for s in sections for c in s["content_refs"]}
    for content_type, section_type in (("page", "about"), ("contact", "contact")):
        if any(s["section_type"] == section_type for s in sections):
            continue
        refs = [
            cid
            for cid, c in contents.items()
            if c.get("content_type") == content_type and cid not in referenced
        ]
        if refs:
            images = [a for cid in refs for a in (contents[cid].get("asset_refs") or [])]
            added.append(
                _new_section(
                    section_type, cfg["titles"][section_type], "Présenter l'organisation et la joindre",
                    priority=priority + len(added), kind="content_items", content_refs=refs,
                    asset_refs=list(dict.fromkeys(images)), layout="detail_page",
                    rationale=f"Règle : contenu « {content_type} » sans rubrique dans la proposition",
                )
            )  # fmt: skip
    if max_sections is not None:
        room = max(0, max_sections - sum(1 for s in sections if s["section_type"] != "home"))
        preference = {"contact": 0, "about": 1, "gallery": 2}
        ranked = sorted(added, key=lambda s: preference.get(s["section_type"], 3))
        warnings += [
            f"Rubriques : « {s['title']} » non ajoutée (au plus {max_sections} rubriques)"
            for s in ranked[room:]
        ]
        kept = {id(s) for s in ranked[:room]}
        added = [s for s in added if id(s) in kept]
    sections.extend(added)
    warnings += [f"Rubriques : « {s['title']} » ajoutée ({s['rationale']})" for s in added]

    # Navigation et accueil : références fusionnées, nouvelles rubriques ajoutées au menu
    nav = blueprint["navigation"]
    items, seen = [], set()
    for item in sorted(nav["items"], key=lambda i: i["order"]):
        ref = remap.get(item["section_ref"], item["section_ref"])
        if ref in seen:
            continue
        seen.add(ref)
        title = next((s["title"] for s in sections if s["section_id"] == ref), item["label"])
        label = title[:24] if item["section_ref"] in remap else item["label"]
        items.append({**item, "section_ref": ref, "label": label, "order": len(items) + 1})
    for s in added:
        items.append(
            {
                "label": s["title"][:24],
                "section_ref": s["section_id"],
                "order": len(items) + 1,
                "icon_keyword": cfg["icons"].get(s["section_type"]),
            }
        )
    nav["items"] = items
    home = blueprint.get("home") or {}
    if home.get("highlight_section_refs"):
        home["highlight_section_refs"] = list(
            dict.fromkeys(remap.get(r, r) for r in home["highlight_section_refs"])
        )
    return warnings
