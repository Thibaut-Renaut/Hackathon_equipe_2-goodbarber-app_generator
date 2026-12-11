"""BlueprintBuilder — sortie `llm-app-architect` → `app-blueprint` + `final-decision-package` (version P04).

Le service crée les identifiants `sec_*`, vérifie chaque référence (faits, contenus, médias, fonctionnalités)
et la navigation (rubriques existantes). Le thème est une copie figée de `brand-design.mobile_theme`.
P09 : une rubrique d'un type non réalisable dans GoodBarber est CONSERVÉE (le blueprint reste indépendant de
GoodBarber) si elle a un fallback réalisable ou si l'agent a signalé une décision humaine à son sujet ; le
SyncPlanner applique le fallback, sinon l'agent sync_mapper, sinon une tâche manuelle. Le package de
décision relie chaque décision humaine aux rubriques concernées (`related_refs`).
"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable
from typing import Any

from app.contracts.schema_registry import schema_version, validate
from app.core.errors import AppError, ErrorCode
from app.core.ids import new_id
from app.services.capability_registry import CapabilityRegistry
from app.services.converters import Known
from app.services.design_rules import apply_design_rules
from app.services.section_rules import apply_section_rules

MIN_SECTIONS = 3  # rubriques avec contenus créables automatiquement (critère M1)
MAX_SECTIONS = (
    10  # ADR-080 : app complète (P04 limitait à 5) ; au-delà, rubriques les moins prioritaires écartées
)
MAX_PROPOSED = 10  # borne du prompt app_architect (4 à 8 rubriques en général, 10 au plus)
_EXCLUSION_REASONS = {
    "low_relevance",
    "outdated",
    "disputed",
    "duplicate",
    "sensitive",
    "not_mobile_relevant",
    "insufficient_evidence",
    "other",
}


def check_app_architect(data: dict[str, Any], known: Known, registry: CapabilityRegistry) -> list[str]:
    errors: list[str] = []
    keys = [s["key"] for s in data["sections"]]
    if len(set(keys)) != len(keys):
        errors.append("sections : clés en double")
    content_sections = [s for s in data["sections"] if s["section_type"] != "home"]
    if len(content_sections) > MAX_PROPOSED:
        errors.append(
            f"sections : au plus {MAX_PROPOSED} rubriques (hors accueil), {len(content_sections)} reçues"
        )
    filled = [
        s
        for s in content_sections
        if registry.content_automatable(s["section_type"])
        and any(c in known.contents for c in s["content_ids"])
    ]
    if len(filled) < MIN_SECTIONS:
        errors.append(
            f"sections : au moins {MIN_SECTIONS} rubriques dont les contenus sont créables "
            "automatiquement (colonne « contenus créables automatiquement » = oui) avec des content_ids "
            f"fournis ; {len(filled)} reçue(s)"
        )
    for i, sec in enumerate(data["sections"]):
        where = f"sections[{i}] ({sec['key']})"
        if (
            not registry.realizable(sec["section_type"])
            and not realizable_fallback(sec, registry)
            and not _mentioned(sec["title"], data["human_decisions_required"])
        ):
            errors.append(
                f"{where} : type « {sec['section_type']} » non réalisable dans GoodBarber (voir la table "
                "de support) ; choisis un type réalisable, donne un fallback réalisable ou signale une "
                "décision humaine qui cite le titre de la rubrique"
            )
        errors += [
            f"{where} : content_id inconnu « {c} »" for c in sec["content_ids"] if c not in known.contents
        ]
        errors += [f"{where} : fact_id inconnu « {f} »" for f in sec["fact_ids"] if f not in known.facts]
        errors += [f"{where} : asset_id inconnu « {a} »" for a in sec["asset_ids"] if a not in known.assets]
        errors += [
            f"{where} : feature_id inconnu « {f} »" for f in sec["feature_ids"] if f not in known.features
        ]
        if sec["data_source_kind"] == "content_items" and not [
            c for c in sec["content_ids"] if c in known.contents
        ]:
            errors.append(f"{where} : data_source_kind content_items sans content_id valide")
    for i, item in enumerate(data["navigation"]["items"]):
        if item["section_key"] not in keys:
            errors.append(f"navigation.items[{i}] : section_key inconnue « {item['section_key']} »")
    identity = data["app_identity"]
    for field in ("icon_asset_id", "logo_asset_id"):
        if identity[field] and identity[field] not in known.assets:
            errors.append(f"app_identity.{field} : asset_id inconnu « {identity[field]} »")
    errors += [
        f"selected_fact_ids : fact_id inconnu « {f} »"
        for f in data["selected_fact_ids"]
        if f not in known.facts
    ]
    errors += [
        f"excluded_facts : fact_id inconnu « {e['fact_id']} »"
        for e in data["excluded_facts"]
        if e["fact_id"] not in known.facts
    ]
    return errors


def realizable_fallback(sec: dict[str, Any], registry: CapabilityRegistry) -> str | None:
    key = "fallback_section_types"
    return next((t for t in sec.get(key) or [] if registry.realizable(t)), None)


def _mentioned(title: str, decisions: list[dict[str, Any]]) -> bool:
    needle = " ".join(title.split()).casefold()
    return bool(needle) and any(
        needle in f"{d.get('topic', '')} {d.get('reason', '')}".casefold() for d in decisions
    )


def _design(design: dict[str, Any] | None) -> dict[str, Any] | None:
    """Choix de design de l'architecte (enums déjà contraints par la sortie structurée) ; justification
    tronquée à la limite du schéma (ADR-077)."""
    if not design:
        return None
    return {**design, "rationale": _clip(design.get("rationale") or "—", 600)}


_CTA_FALLBACK_TYPES: dict[str, tuple[str, ...]] = {
    "tel": ("contact",),
    "mailto": ("contact",),
    "sms": ("contact",),
    "geo": ("map_locations", "contact"),
    "maps": ("map_locations", "contact"),
}


def _cta(
    cta: dict[str, Any] | None,
    section_ids: dict[str, str],
    sections: list[dict[str, Any]],
    warnings: list[str],
) -> dict[str, Any] | None:
    """Bouton d'action de l'accueil (ADR-080) : cible = rubrique du plan (clé locale) ou URL http(s).
    ADR-085 : un lien d'appel ou d'email (`tel:`, `mailto:`, `sms:`) vise la rubrique Contact, un lien de
    carte (`geo:`, `maps:`) la rubrique d'accès ; toute autre cible inutilisable retire le bouton, avec un
    avertissement (jamais en silence)."""
    if not cta or not (cta.get("label") or "").strip():
        return None
    label = _clip(cta["label"].strip(), 30)
    target = (cta.get("target") or "").strip()
    if target in section_ids:
        return {"label": label, "target": section_ids[target]}
    if re.match(r"^https?://", target):
        return {"label": label, "target": target}
    scheme = target.split(":", 1)[0].casefold() if ":" in target else ""
    wanted = _CTA_FALLBACK_TYPES.get(scheme, ())
    section = next((s for t in wanted for s in sections if s["section_type"] == t), None)
    if section is None:
        warnings.append(
            f"Accueil : bouton « {label} » retiré (cible « {target[:60]} » : ni rubrique du plan ni URL"
            + (", et aucune rubrique pour la remplacer)" if wanted else ")")
        )
        return None
    warnings.append(
        f"Accueil : bouton « {label} » dirigé vers la rubrique « {section['title']} » "
        f"(cible « {target[:60]} » non utilisable dans l'app)"
    )
    return {"label": label, "target": section["section_id"]}


_QUOTES = str.maketrans({"’": "'", "‘": "'", "ʼ": "'", "“": '"', "”": '"', "«": '"', "»": '"', "\u00a0": " "})


def _norm(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).translate(_QUOTES).casefold().split())


def _headline_origin(
    headline: str, origin: str, source_texts: Iterable[str] | None, warnings: list[str]
) -> str:
    """ADR-085 : une accroche `existing` doit se retrouver mot pour mot dans un fait, une citation ou un
    contenu ; sinon elle passe en `adapted` (texte retravaillé par l'IA), avec un avertissement."""
    if origin != "existing" or source_texts is None:
        return origin
    needle = _norm(headline).strip(" .!")
    if needle and any(needle in _norm(t) for t in source_texts if t):
        return origin
    warnings.append(
        f"Accueil : accroche « {headline} » non retrouvée mot pour mot dans les sources : origine adapted"
    )
    return "adapted"


def _clip(text: str, limit: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def build_blueprint(
    data: dict[str, Any],
    *,
    project_id: str,
    version: int,
    known: Known,
    registry: CapabilityRegistry,
    refs: dict[str, str],
    brand: dict[str, Any],
    strategy: dict[str, Any],
    contents: dict[str, dict[str, Any]],
    facts_available: int,
    facts_sent: int,
    selection_rule: str,
    decision_version: int,
    assets: list[dict[str, Any]] | None = None,
    source_texts: Iterable[str] | None = None,
) -> tuple[dict[str, Any], dict[str, Any], list[str]]:
    """Retourne (blueprint, final-decision-package, avertissements). Le ref du blueprint est renseigné par
    l'appelant dans le package après enregistrement (`app_blueprint_ref`)."""
    warnings: list[str] = []
    section_ids: dict[str, str] = {}
    sections: list[dict[str, Any]] = []
    manual_sections: list[tuple[str, dict[str, Any]]] = []

    def rank(sec: dict[str, Any]) -> tuple[bool, bool, int]:
        automatable = registry.content_automatable(sec["section_type"]) and any(
            c in known.contents for c in sec["content_ids"]
        )
        return (sec["section_type"] != "home", not automatable, sec["priority"])

    ordered = sorted(data["sections"], key=rank)
    kept_content = 0
    for sec in ordered:
        if sec["section_type"] != "home" and kept_content >= MAX_SECTIONS:
            warnings.append(f"Rubrique « {sec['title']} » non retenue : au plus {MAX_SECTIONS} rubriques")
            continue
        manual = False
        if not registry.realizable(sec["section_type"]):
            fallback = realizable_fallback(sec, registry)
            if fallback is None and not _mentioned(sec["title"], data["human_decisions_required"]):
                warnings.append(
                    f"Rubrique « {sec['title']} » écartée : type {sec['section_type']} non réalisable, "
                    "sans fallback ni décision humaine"
                )
                continue
            manual = fallback is None
            warnings.append(
                f"Rubrique « {sec['title']} » : type {sec['section_type']} non réalisable ⇒ "
                + (f"fallback {fallback}" if fallback else "décision humaine / action manuelle")
            )
        content_refs = [c for c in dict.fromkeys(sec["content_ids"]) if c in known.contents]
        kind = sec["data_source_kind"]
        if kind == "content_items" and not content_refs:
            warnings.append(f"Rubrique « {sec['title']} » écartée : aucun contenu valide")
            continue
        sid = new_id("sec")
        section_ids[sec["key"]] = sid
        if manual:
            manual_sections.append((sid, sec))
        if sec["section_type"] != "home":
            kept_content += 1
        url = (
            sec["data_source_url"]
            if sec["data_source_url"] and re.match(r"^https?://", sec["data_source_url"])
            else None
        )
        sections.append(
            {
                "section_id": sid,
                "section_type": sec["section_type"],
                "title": _clip(sec["title"], 40),
                "purpose": sec["purpose"],
                "layout_hint": sec["layout_hint"],
                "detail_style": sec.get("detail_style"),
                "data_source": {"kind": kind, "url": url, "open_data_source_ref": None},
                "content_refs": content_refs,
                "asset_refs": [a for a in dict.fromkeys(sec["asset_ids"]) if a in known.assets],
                "feature_refs": [f for f in dict.fromkeys(sec["feature_ids"]) if f in known.features],
                "fact_refs": [f for f in dict.fromkeys(sec["fact_ids"]) if f in known.facts],
                "priority": max(1, int(sec["priority"])),
                "rationale": sec["rationale"] or "—",
                "contains_generated_content": any(
                    contents[c]["origin_type"] == "generated_proposal" for c in content_refs
                ),
                "fallback_section_types": [
                    t for t in sec["fallback_section_types"] if t != sec["section_type"]
                ],
            }
        )
    filled = [s for s in sections if registry.content_automatable(s["section_type"]) and s["content_refs"]]
    if len(filled) < MIN_SECTIONS:
        warnings.append(
            f"Seulement {len(filled)} rubrique(s) avec contenus créables automatiquement "
            f"(objectif M1 : {MIN_SECTIONS})"
        )
    if not [s for s in sections if s["section_type"] != "home"]:
        raise AppError(ErrorCode.invalid_llm_output, "app_architect : aucune rubrique réalisable")
    nav_items = []
    for item in sorted(data["navigation"]["items"], key=lambda i: i["order"]):
        if item["section_key"] in section_ids:
            nav_items.append(
                {
                    "label": _clip(item["label"], 24),
                    "section_ref": section_ids[item["section_key"]],
                    "order": len(nav_items) + 1,
                    "icon_keyword": item["icon_keyword"],
                }
            )
    if not nav_items:  # navigation vide : règle déterministe (rubriques dans l'ordre de priorité)
        warnings.append("Navigation proposée invalide : reconstruite à partir des rubriques")
        nav_items = [
            {
                "label": _clip(s["title"], 24),
                "section_ref": s["section_id"],
                "order": i + 1,
                "icon_keyword": None,
            }
            for i, s in enumerate(sections)
        ]
    identity = data["app_identity"]
    theme = brand["mobile_theme"]
    home = data["home"]
    headline = _clip(home["headline"] or identity["name"], 120)
    if source_texts is not None:
        source_texts = list(source_texts)
    blueprint = {
        "schema_version": schema_version("app-blueprint"),
        "project_id": project_id,
        "version": version,
        "parent_version": None,
        "status": "in_review",
        "inputs": {
            "business_dna_ref": refs["business_dna"],
            "mobile_strategy_ref": refs["mobile_strategy"],
            "brand_design_ref": refs["brand_design"],
            "content_package_ref": refs["content_package"],
            "capability_registry_ref": refs.get("goodbarber_capabilities"),
        },
        "app_identity": {
            "name": _clip(identity["name"], 60) or "App",
            "short_description": _clip(identity["short_description"], 300),
            "language": identity["language"] or "fr",
            "icon_asset_ref": identity["icon_asset_id"]
            if identity["icon_asset_id"] in known.assets
            else None,
            "logo_asset_ref": identity["logo_asset_id"]
            if identity["logo_asset_id"] in known.assets
            else None,
            "fact_refs": [f for f in dict.fromkeys(identity["fact_ids"]) if f in known.facts],
        },
        "strategy": {
            "archetype": data["archetype"] or strategy["app_archetype"],
            "objective_refs": [o["objective_id"] for o in strategy["objectives"]],
            "audience_refs": sorted({a for o in strategy["objectives"] for a in o["audience_refs"]}),
            "feature_refs": sorted({f for s in sections for f in s["feature_refs"]}),
            "pitch": data["pitch"] or None,
        },
        "theme": {
            "brand_design_ref": refs["brand_design"],
            "colors": {k: v["value"] for k, v in theme["colors"].items()},
            "fonts": {
                "heading": theme["fonts"]["heading"]["family"],
                "body": theme["fonts"]["body"]["family"],
            },
            "corner_style": theme.get("corner_style"),
        },
        "design": _design(data.get("design")),
        "navigation": {"pattern": data["navigation"]["pattern"], "items": nav_items},
        "home": {
            "hero_asset_ref": home["hero_asset_id"] if home["hero_asset_id"] in known.assets else None,
            "headline": headline,
            "headline_origin": _headline_origin(headline, home["headline_origin"], source_texts, warnings),
            "subheadline": _clip(home["subheadline"], 200) if home["subheadline"] else None,
            "highlight_section_refs": [
                section_ids[k] for k in home["highlight_section_keys"] if k in section_ids
            ],
            "primary_cta": _cta(home.get("primary_cta"), section_ids, sections, warnings),
        },
        "sections": sections,
        "selection": {"final_decision_ref": f"final_decision_package:v{decision_version}"},
        "decision_log": [
            {
                "decision": d["decision"],
                "rationale": d["rationale"],
                "fact_refs": [f for f in d["fact_ids"] if f in known.facts],
                "alternatives_considered": d["alternatives_considered"],
                "decided_by": "agent",
            }
            for d in data["decision_log"]
        ]
        or [
            {
                "decision": "Architecture proposée par l'agent",
                "rationale": data["decision_summary"] or "—",
                "fact_refs": [],
                "alternatives_considered": [],
                "decided_by": "agent",
            }
        ],
    }
    warnings += apply_section_rules(blueprint, contents, assets or [], MAX_SECTIONS)  # ADR-080, ADR-085
    warnings += apply_design_rules(blueprint, contents)  # ADR-078 : seuils de config/design_rules.json
    errors = validate("app-blueprint", blueprint)
    if errors:
        raise AppError(ErrorCode.schema_validation, "app-blueprint invalide : " + " ; ".join(errors[:5]))
    package = {
        "schema_version": schema_version("final-decision-package"),
        "project_id": project_id,
        "version": decision_version,
        "inputs": {
            "business_dna_ref": refs["business_dna"],
            "mobile_strategy_ref": refs["mobile_strategy"],
            "brand_design_ref": refs["brand_design"],
            "content_package_ref": refs["content_package"],
            "competitive_report_ref": None,
            "capability_registry_ref": refs.get("goodbarber_capabilities"),
        },
        "context_selection": {
            "facts_available": facts_available,
            "facts_sent": facts_sent,
            "selection_rule": selection_rule,
        },
        "selected_fact_refs": [f for f in dict.fromkeys(data["selected_fact_ids"]) if f in known.facts],
        "excluded_facts": [
            {
                "fact_ref": e["fact_id"],
                "reason": e["reason"] if e["reason"] in _EXCLUSION_REASONS else "other",
                "note": e["note"],
            }
            for e in data["excluded_facts"]
            if e["fact_id"] in known.facts
        ],
        "unresolved_questions": data["unresolved_questions"],
        "human_decisions_required": _human_decisions(data, sections, manual_sections),
        "app_blueprint_ref": f"app_blueprint:v{version}",
        "decision_summary": data["decision_summary"] or "—",
    }
    return blueprint, package, warnings


def _human_decisions(
    data: dict[str, Any],
    sections: list[dict[str, Any]],
    manual_sections: list[tuple[str, dict[str, Any]]],
) -> list[dict[str, Any]]:
    """Décisions de l'agent reliées aux rubriques qu'elles citent (titre, règle déterministe), plus une
    décision par rubrique non réalisable sans fallback (création manuelle ou remplacement)."""
    out = []
    for h in data["human_decisions_required"]:
        related = [s["section_id"] for s in sections if _mentioned(s["title"], [h])]
        out.append(
            {
                "topic": h["topic"],
                "reason": h["reason"],
                "related_refs": related,
                "blocking": bool(h.get("blocking")),
            }
        )
    for sid, sec in manual_sections:
        if any(sid in d["related_refs"] for d in out):
            continue
        out.append(
            {
                "topic": f"Rubrique « {sec['title']} »",
                "reason": f"Type {sec['section_type']} non réalisable automatiquement dans GoodBarber, sans "
                "fallback : à créer à la main ou à remplacer",
                "related_refs": [sid],
                "blocking": False,
            }
        )
    return out
