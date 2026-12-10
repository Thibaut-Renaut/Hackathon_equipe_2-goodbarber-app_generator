"""Conversion des sorties LLM (`schemas/llm/*`) en artefacts canoniques, avec vérification des références.

Règle d'or : le LLM ne fabrique ni identifiant, ni provenance, ni score. Ici :
- `check_*` liste les violations (ids inconnus, preuve manquante) : elles sont renvoyées UNE fois au modèle
  par `run_agent(semantic_check=…)` ;
- `to_*` construit l'artefact (ids `aud_/obj_/feat_/cnt_/ctr_` créés par le service) et écarte, avec un
  avertissement tracé, tout élément encore fautif. Rien n'est corrigé en silence.
P08 complète (contrôle heuristique des chiffres/dates des contenus générés, sélection de contexte budgétée).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from app.contracts.schema_registry import schema_version, validate
from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.core.ids import new_id
from app.services.fact_builder import slug

_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_FIELD = re.compile(r"^[a-z][a-z0-9_]*$")


@dataclass
class Known:
    facts: set[str] = field(default_factory=set)
    documents: set[str] = field(default_factory=set)
    assets: set[str] = field(default_factory=set)
    audiences: set[str] = field(default_factory=set)
    sources: set[str] = field(default_factory=set)
    open_data_sources: set[str] = field(default_factory=set)
    contents: set[str] = field(default_factory=set)
    features: set[str] = field(default_factory=set)


def _unknown(ids: list[str], known: set[str], label: str, where: str) -> list[str]:
    return [
        f"{where} : {label} inconnu « {i} » (utilise uniquement les identifiants fournis)"
        for i in ids
        if i not in known
    ]


def _field(name: str) -> str:
    candidate = slug(name)
    return candidate if _FIELD.match(candidate) else f"f_{candidate}"


def _date(value: str | None) -> str | None:
    return value if value and _DATE.match(value) else None


# -- Business DNA ---------------------------------------------------------------------------------------


def check_business_dna(data: dict[str, Any], known: Known) -> list[str]:
    errors = _unknown(data["entity"]["summary_fact_ids"], known.facts, "fact_id", "entity.summary_fact_ids")
    for i, aud in enumerate(data["audiences"]):
        errors += _unknown(aud["fact_ids"], known.facts, "fact_id", f"audiences[{i}]")
        if aud["origin"] == "observed" and not aud["fact_ids"]:
            errors.append(f"audiences[{i}] : public observé sans fact_id")
        if aud["origin"] == "inferred" and not (aud["reason"] or "").strip():
            errors.append(f"audiences[{i}] : public inféré sans raison")
    for name, module in data["modules"].items():
        for j, item in enumerate(module["observed"]):
            errors += _unknown(item["fact_ids"], known.facts, "fact_id", f"modules.{name}.observed[{j}]")
            if not item["fact_ids"]:
                errors.append(f"modules.{name}.observed[{j}] : valeur observée sans fact_id")
        for j, item in enumerate(module["inferred"]):
            errors += _unknown(item["fact_ids"], known.facts, "fact_id", f"modules.{name}.inferred[{j}]")
            if not item["fact_ids"]:
                errors.append(f"modules.{name}.inferred[{j}] : inférence sans fait de base")
    for i, ctr in enumerate(data["contradictions"]):
        errors += _unknown(ctr["fact_ids"], known.facts, "fact_id", f"contradictions[{i}]")
    return errors


def _completeness(modules: dict[str, Any], organization_type: str) -> dict[str, float]:
    expectations = get_settings().config["dna_expectations"]
    expected = {**expectations["default"], **expectations.get("overrides", {}).get(organization_type, {})}
    status_score = {"complete": 1.0, "partial": 0.5}
    out = {}
    for name, module in modules.items():
        wanted = set(expected.get(name, []))
        filled = {i["field"] for i in module["observed"]} | {i["field"] for i in module["inferred"]}
        out[name] = (
            round(len(wanted & filled) / len(wanted), 2)
            if wanted
            else status_score.get(module["status"], 0.0)
        )
    return out


def to_business_dna(
    data: dict[str, Any],
    *,
    project_id: str,
    version: int,
    known: Known,
    registry: dict[str, Any],
    documents: int,
) -> tuple[dict[str, Any], list[str]]:
    warnings: list[str] = []
    facts = known.facts

    def keep(ids: list[str]) -> list[str]:
        return [i for i in dict.fromkeys(ids) if i in facts]

    audiences = []
    for aud in data["audiences"]:
        refs = keep(aud["fact_ids"])
        reason = (aud["reason"] or "").strip() or None
        if aud["origin"] == "observed" and not refs:
            warnings.append(f"Public « {aud['label']} » écarté : observé sans fait valide")
            continue
        if aud["origin"] == "inferred" and not reason:
            warnings.append(f"Public « {aud['label']} » écarté : inféré sans raison")
            continue
        audiences.append(
            {
                "audience_id": new_id("aud"),
                "label": aud["label"],
                "needs": aud["needs"],
                "origin": aud["origin"],
                "reason": reason,
                "fact_refs": refs,
            }
        )

    modules: dict[str, Any] = {}
    used: set[str] = set()
    for name, module in data["modules"].items():
        observed, inferred = [], []
        for item in module["observed"]:
            refs = keep(item["fact_ids"])
            if not refs:
                warnings.append(f"{name}.{item['field']} écarté : aucune preuve valide")
                continue
            used.update(refs)
            observed.append(
                {
                    "field": _field(item["field"]),
                    "value": item["value_text"],
                    "fact_refs": refs,
                    "valid_from": _date(item["valid_from"]),
                    "valid_to": _date(item["valid_to"]),
                    "is_current": None,
                }
            )
        for item in module["inferred"]:
            refs = keep(item["fact_ids"])
            if not refs or not item["reason"].strip():
                warnings.append(f"{name}.{item['field']} (inféré) écarté : sans fait de base ou sans raison")
                continue
            used.update(refs)
            inferred.append(
                {
                    "field": _field(item["field"]),
                    "value": item["value_text"],
                    "reason": item["reason"],
                    "fact_refs": refs,
                    "llm_self_confidence": max(0.0, min(1.0, float(item["self_confidence"]))),
                }
            )
        modules[name] = {
            "status": module["status"],
            "observed": observed,
            "inferred": inferred,
            "contradiction_refs": [],
            "notes": module["notes"],
        }

    contradictions = []
    for ctr in data["contradictions"]:
        refs = keep(ctr["fact_ids"])
        if len(refs) < 2:
            warnings.append("Contradiction écartée : moins de deux faits valides")
            continue
        contradictions.append(
            {
                "group_id": new_id("ctr"),
                "fact_refs": refs,
                "description": ctr["description"],
                "proposed_rule": ctr["proposed_rule"],
                "resolution_status": "unresolved",
                "retained_fact_ref": None,
            }
        )

    entity = data["entity"]
    summary_refs = keep(entity["summary_fact_ids"])
    used.update(summary_refs)
    for aud in audiences:
        used.update(aud["fact_refs"])
    org_type = entity["organization_type"]
    dna = {
        "schema_version": schema_version("business-dna"),
        "project_id": project_id,
        "version": version,
        "entity": {
            "primary_name": entity["primary_name"] or registry["entity_resolution"]["primary_name"],
            "aliases": entity["aliases"],
            # Statut de résolution : celui du Source Registry (service), jamais l'avis du LLM.
            "entity_resolution_status": registry["entity_resolution"]["status"],
            "organization_type": org_type,
            "sector_labels": entity["sector_labels"],
            "one_line_summary": (entity["one_line_summary"] or None) and entity["one_line_summary"][:300],
            "summary_fact_refs": summary_refs,
        },
        "audiences": audiences,
        "modules": modules,
        "coverage": {
            "source_count": len(registry["sources"]),
            "document_count": documents,
            "fact_count": len(facts),
            "facts_used": len(used),
            "module_completeness": _completeness(modules, org_type),
        },
        "contradictions": contradictions,
        "gaps": data["gaps"],
        "questions_for_user": data["questions_for_user"],
    }
    _raise_if_invalid("business-dna", dna)
    return dna, warnings


# -- Mobile strategy ------------------------------------------------------------------------------------


def check_mobile_strategy(data: dict[str, Any], known: Known) -> list[str]:
    errors: list[str] = []
    keys = {o["key"] for o in data["objectives"]}
    if not data["objectives"]:
        errors.append("objectives : au moins un objectif est requis")
    for i, obj in enumerate(data["objectives"]):
        errors += _unknown(obj["audience_ids"], known.audiences, "audience_id", f"objectives[{i}]")
        errors += _unknown(obj["fact_ids"], known.facts, "fact_id", f"objectives[{i}]")
    for i, feat in enumerate(data["feature_recommendations"]):
        errors += _unknown(
            feat["audience_ids"], known.audiences, "audience_id", f"feature_recommendations[{i}]"
        )
        errors += _unknown(feat["fact_ids"], known.facts, "fact_id", f"feature_recommendations[{i}]")
        errors += [
            f"feature_recommendations[{i}] : objective_key inconnue « {k} »"
            for k in feat["objective_keys"]
            if k not in keys
        ]
        if not feat["section_type_candidates"]:
            errors.append(f"feature_recommendations[{i}] : aucun type de rubrique candidat")
    for i, journey in enumerate(data["audience_journeys"]):
        errors += _unknown(
            [journey["audience_id"]], known.audiences, "audience_id", f"audience_journeys[{i}]"
        )
    for i, opp in enumerate(data["open_data_opportunities"]):
        errors += _unknown(
            [opp["source_id"]],
            known.open_data_sources,
            "source_id open data",
            f"open_data_opportunities[{i}]",
        )
    return errors


def to_mobile_strategy(
    data: dict[str, Any], *, project_id: str, version: int, dna_ref: str, known: Known
) -> tuple[dict[str, Any], list[str]]:
    warnings: list[str] = []

    def keep(ids: list[str], pool: set[str]) -> list[str]:
        return [i for i in dict.fromkeys(ids) if i in pool]

    objective_ids = {o["key"]: new_id("obj") for o in data["objectives"]}
    objectives = [
        {
            "objective_id": objective_ids[o["key"]],
            "objective": o["objective"],
            "priority": o["priority"],
            "origin": o["origin"],
            "audience_refs": keep(o["audience_ids"], known.audiences),
            "evidence_refs": keep(o["fact_ids"], known.facts),
            "success_indicator": o["success_indicator"],
            "rationale": o["rationale"],
        }
        for o in data["objectives"]
    ]
    if not objectives:
        raise AppError(ErrorCode.invalid_llm_output, "mobile_strategy : aucun objectif exploitable")
    features = []
    for feat in data["feature_recommendations"]:
        if not feat["section_type_candidates"]:
            warnings.append(f"Fonctionnalité « {feat['feature']} » écartée : aucun type de rubrique")
            continue
        features.append(
            {
                "feature_id": new_id("feat"),
                "feature": feat["feature"],
                "user_need": feat["user_need"],
                "business_value": feat["business_value"],
                "objective_refs": [objective_ids[k] for k in feat["objective_keys"] if k in objective_ids],
                "audience_refs": keep(feat["audience_ids"], known.audiences),
                "priority": feat["priority"],
                "effort": feat["effort"],
                "content_available": feat["content_available"],
                "risk": feat["risk"],
                "evidence_refs": keep(feat["fact_ids"], known.facts),
                "section_type_candidates": feat["section_type_candidates"],
                "uses_open_data": feat["uses_open_data"],
            }
        )
    journeys = []
    for journey in data["audience_journeys"]:
        if journey["audience_id"] not in known.audiences:
            warnings.append(f"Parcours écarté : public inconnu {journey['audience_id']}")
            continue
        if journey["steps"]:
            journeys.append(
                {
                    "audience_ref": journey["audience_id"],
                    "scenario": journey["scenario"],
                    "steps": journey["steps"],
                }
            )
    strategy = {
        "schema_version": schema_version("mobile-strategy"),
        "project_id": project_id,
        "version": version,
        "business_dna_ref": dna_ref,
        "app_archetype": data["app_archetype"],
        "objectives": objectives,
        "audience_journeys": journeys,
        "feature_recommendations": features,
        "open_data_opportunities": [
            {"source_ref": o["source_id"], "use_case": o["use_case"], "feature_ref": None}
            for o in data["open_data_opportunities"]
            if o["source_id"] in known.open_data_sources
        ],
        "open_questions": data["open_questions"],
    }
    _raise_if_invalid("mobile-strategy", strategy)
    return strategy, warnings


# -- Content package ------------------------------------------------------------------------------------


def check_content_items(data: dict[str, Any], known: Known) -> list[str]:
    errors: list[str] = []
    for i, item in enumerate(data["items"]):
        where = f"items[{i}]"
        errors += _unknown(item["fact_ids"], known.facts, "fact_id", where)
        errors += _unknown(item["source_document_ids"], known.documents, "document_id", where)
        errors += _unknown(item["asset_ids"], known.assets, "asset_id", where)
        if item["origin_type"] in ("existing", "adapted") and not (
            item["fact_ids"] and item["source_document_ids"]
        ):
            errors.append(f"{where} : contenu {item['origin_type']} sans fact_ids ET source_document_ids")
        if item["origin_type"] == "generated_proposal" and not (item["generation_disclosure"] or "").strip():
            errors.append(f"{where} : contenu généré sans generation_disclosure")
        if item["content_type"] == "event" and not item["event"]:
            errors.append(f"{where} : événement sans bloc event")
    return errors


def _content_item(
    item: dict[str, Any], known: Known, fact_text: str
) -> tuple[dict[str, Any] | None, str | None]:
    facts = [i for i in dict.fromkeys(item["fact_ids"]) if i in known.facts]
    docs = [i for i in dict.fromkeys(item["source_document_ids"]) if i in known.documents]
    origin = item["origin_type"]
    if origin in ("existing", "adapted") and not (facts and docs):
        return None, f"Contenu « {item['title'][:60]} » écarté : {origin} sans fait ni document valides"
    disclosure = (item["generation_disclosure"] or "").strip() or None
    if origin == "generated_proposal" and not disclosure:
        return None, f"Contenu « {item['title'][:60]} » écarté : généré sans mention de génération"
    out: dict[str, Any] = {
        "content_id": new_id("cnt"),
        "content_type": item["content_type"],
        "origin_type": origin,
        "title": item["title"][:200],
        "summary": (item["summary"] or None) and item["summary"][:400],
        "body": item["body_markdown"],
        "body_format": "markdown",
        "language": None,
        "category_ref": slug(item["category_label"]) if item["category_label"] else None,
        "event": None,
        "offer": None,
        "place": None,
        "contact_points": [
            {"kind": c["kind"], "value": c["value"], "label": None} for c in item["contact_points"]
        ],
        "links": [],
        "source_document_refs": docs,
        "fact_refs": facts,
        "asset_refs": [i for i in dict.fromkeys(item["asset_ids"]) if i in known.assets],
        "published_at": None,
        "valid_until": None,
        "status": "needs_review" if origin == "generated_proposal" else "ready",
        "generation_disclosure": disclosure,
        "editorial_notes": [],
    }
    if item["event"]:
        ev = item["event"]
        out["event"] = {
            "start": ev["start"],
            "end": ev["end"],
            "all_day": ev["all_day"],
            "location_content_ref": None,
            "registration_url": ev["registration_url"],
        }
    if item["offer"]:
        of = item["offer"]
        price = (
            {"amount": of["price_amount"], "currency": of["currency"], "conditions": None}
            if of["price_amount"] is not None and of["currency"]
            else None
        )
        out["offer"] = {
            "price": price,
            "price_label": of["price_label"],
            "availability": None,
            "booking_url": of["booking_url"],
        }
    if item["place"]:
        pl = item["place"]
        geo = None
        if pl["lat"] is not None and pl["lon"] is not None:
            # Coordonnées acceptées seulement si elles figurent dans les faits (jamais devinées).
            if str(pl["lat"]) in fact_text and str(pl["lon"]) in fact_text:
                geo = {"lat": pl["lat"], "lon": pl["lon"]}
            else:
                out["editorial_notes"].append("Coordonnées proposées absentes des faits : retirées")
        address = {"formatted": pl["address_formatted"]} if pl["address_formatted"] else None
        out["place"] = {"address": address, "geo": geo, "opening_hours": []}
    return out, None


def to_content_package(
    data: dict[str, Any], *, project_id: str, version: int, known: Known, fact_text: str
) -> tuple[dict[str, Any], list[str]]:
    warnings: list[str] = []
    items = []
    for raw in data["items"]:
        item, warning = _content_item(raw, known, fact_text)
        if warning:
            warnings.append(warning)
        if item:
            items.append(item)
    categories: dict[str, dict[str, Any]] = {}
    for raw, item in zip(data["items"], items, strict=False):
        del raw
        if item["category_ref"]:
            categories.setdefault(
                item["category_ref"], {"category_id": item["category_ref"], "label": "", "content_refs": []}
            )["content_refs"].append(item["content_id"])
    labels = {slug(r["category_label"]): r["category_label"] for r in data["items"] if r["category_label"]}
    for cat_id, cat in categories.items():
        cat["label"] = labels.get(cat_id, cat_id)
    package = {
        "schema_version": schema_version("content-package"),
        "project_id": project_id,
        "version": version,
        "items": items,
        "categories": list(categories.values()),
        "gaps": [
            {
                "description": g["description"],
                "section_type": g["section_type"] if g["section_type"] in _section_types() else None,
                "proposed_action": g["proposed_action"],
            }
            for g in data["gaps"]
        ],
    }
    # Un item qui viole encore le schéma (date mal formée, URL invalide…) est écarté, pas corrigé.
    for _ in range(len(items) + 1):
        errors = validate("content-package", package)
        bad = {int(m.group(1)) for e in errors if (m := re.match(r"^items/(\d+)/", e))}
        if not errors:
            break
        if not bad:
            raise AppError(
                ErrorCode.schema_validation, "content-package invalide : " + " ; ".join(errors[:3])
            )
        for index in sorted(bad, reverse=True):
            warnings.append(
                f"Contenu « {package['items'][index]['title'][:60]} » écarté : non conforme au schéma"
            )
            removed = package["items"].pop(index)["content_id"]
            for cat in package["categories"]:
                cat["content_refs"] = [c for c in cat["content_refs"] if c != removed]
    return package, warnings


def _section_types() -> set[str]:
    from app.contracts.schema_registry import _load  # noqa: PLC0415

    return set(_load()[1]["common"]["$defs"]["SectionType"]["enum"])


def _raise_if_invalid(name: str, doc: dict[str, Any]) -> None:
    errors = validate(name, doc)
    if errors:
        raise AppError(ErrorCode.schema_validation, f"{name} invalide : " + " ; ".join(errors[:5]))
