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
from datetime import UTC, date, datetime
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
    if not value or not _DATE.match(value):
        return None
    try:
        date.fromisoformat(value)
    except ValueError:
        return None
    return value


# -- Business DNA ---------------------------------------------------------------------------------------


def check_business_dna(data: dict[str, Any], known: Known) -> list[str]:
    errors = _unknown(data["entity"]["summary_fact_ids"], known.facts, "fact_id", "entity.summary_fact_ids")
    for i, aud in enumerate(data["audiences"]):
        errors += _unknown(aud["fact_ids"], known.facts, "fact_id", f"audiences[{i}]")
        if aud["origin"] == "observed" and not aud["fact_ids"]:
            errors.append(f"audiences[{i}] : public observé sans fact_id")
        if aud["origin"] == "inferred" and not (aud["reason"] or "").strip():
            errors.append(f"audiences[{i}] : public inféré sans raison")
    prefixes = tuple(_expectations().get("competitor_field_prefixes", []))
    for name, module in data["modules"].items():
        for j, item in enumerate(module["observed"]):
            errors += _unknown(item["fact_ids"], known.facts, "fact_id", f"modules.{name}.observed[{j}]")
            if not item["fact_ids"]:
                errors.append(f"modules.{name}.observed[{j}] : valeur observée sans fact_id")
        for j, item in enumerate(module["inferred"]):
            errors += _unknown(item["fact_ids"], known.facts, "fact_id", f"modules.{name}.inferred[{j}]")
            if not item["fact_ids"]:
                errors.append(f"modules.{name}.inferred[{j}] : inférence sans fait de base")
            if not (item["reason"] or "").strip():
                errors.append(f"modules.{name}.inferred[{j}] : inférence sans raison")
        if name == "competitors_and_market" and prefixes:
            for kind in ("observed", "inferred"):
                for j, item in enumerate(module[kind]):
                    if not _field(item["field"]).startswith(prefixes):
                        errors.append(
                            f"modules.{name}.{kind}[{j}] : field « {item['field']} » doit commencer par "
                            + " / ".join(prefixes)
                            + " (concurrent direct, indirect ou inspiration)"
                        )
    for i, ctr in enumerate(data["contradictions"]):
        errors += _unknown(ctr["fact_ids"], known.facts, "fact_id", f"contradictions[{i}]")
    return errors


def _expectations() -> dict[str, Any]:
    return get_settings().config["dna_expectations"]


def _expected_fields(organization_type: str) -> dict[str, list[str]]:
    expectations = _expectations()
    return {**expectations["default"], **expectations.get("overrides", {}).get(organization_type, {})}


def _is_current(valid_from: str | None, valid_to: str | None, today: date) -> bool | None:
    """Information périssable : courante si aujourd'hui est dans [valid_from, valid_to] ; None sans dates."""
    if not valid_from and not valid_to:
        return None
    if valid_from and date.fromisoformat(valid_from) > today:
        return False
    return not (valid_to and date.fromisoformat(valid_to) < today)


def _validity_from_facts(
    refs: list[str], validity: dict[str, tuple[str | None, str | None]]
) -> tuple[str | None, str | None, str | None]:
    """Dates de validité reprises des faits cités : seulement si tous les faits datés portent la même
    période ; sinon aucune date et une note (périodes divergentes à arbitrer)."""
    periods = {(_date(f), _date(t)) for f, t in (validity.get(r, (None, None)) for r in refs)}
    periods.discard((None, None))
    if not periods:
        return None, None, None
    if len(periods) > 1:
        return None, None, "faits cités avec des périodes de validité différentes : dates non reprises"
    valid_from, valid_to = periods.pop()
    return valid_from, valid_to, None


def _completeness(modules: dict[str, Any], organization_type: str) -> dict[str, float]:
    """Complétude par module = champs attendus remplis / champs attendus (config/dna_expectations.json).
    Module sans champ attendu : 1 si l'agent le dit complet, 0,5 si partiel, 0 sinon."""
    expected = _expected_fields(organization_type)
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


def _missing_field_questions(modules: dict[str, Any], organization_type: str) -> list[str]:
    """Question à l'utilisateur pour chaque champ attendu absent dont l'action est ask_user et qui a une
    question configurée (config/dna_expectations.json `gap_questions`)."""
    expectations = _expectations()
    actions = expectations.get("gap_actions", {})
    texts = expectations.get("gap_questions", {})
    out = []
    for name, wanted in _expected_fields(organization_type).items():
        module = modules.get(name)
        if module is None or module["status"] == "not_applicable":
            continue
        filled = {i["field"] for i in module["observed"]} | {i["field"] for i in module["inferred"]}
        out += [texts[f] for f in wanted if f not in filled and actions.get(f) == "ask_user" and texts.get(f)]
    return out


def _missing_field_gaps(
    modules: dict[str, Any], organization_type: str, gaps: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """Lacune explicite pour chaque champ attendu absent d'un module sans lacune signalée par l'agent."""
    expectations = _expectations()
    actions = expectations.get("gap_actions", {})
    default = expectations.get("default_gap_action", "targeted_search")
    flagged = {g["module"] for g in gaps}
    out = []
    for name, wanted in _expected_fields(organization_type).items():
        module = modules.get(name)
        if module is None or name in flagged or module["status"] == "not_applicable":
            continue
        filled = {i["field"] for i in module["observed"]} | {i["field"] for i in module["inferred"]}
        for missing in [f for f in wanted if f not in filled]:
            out.append(
                {
                    "module": name,
                    "description": f"Champ attendu absent : {missing} (complétude calculée par le service)",
                    "recommended_action": actions.get(missing, default),
                    "suggested_query": None,
                }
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
    total_facts: int | None = None,
    system_contradictions: dict[str, list[str]] | None = None,
    extra_gaps: list[dict[str, Any]] | None = None,
    extra_questions: list[str] | None = None,
    fact_validity: dict[str, tuple[str | None, str | None]] | None = None,
    today: date | None = None,
) -> tuple[dict[str, Any], list[str]]:
    """`system_contradictions` : groupes déjà détectés par le système (faits portant un
    `contradiction_group_id`) ; ils sont TOUJOURS conservés, même si l'agent les omet.
    `extra_gaps` : lacunes critiques que le gap filler n'a pas comblées (restent explicites).
    `extra_questions` : questions du service (lacunes critiques non comblées), placées avant celles
    de l'agent. `fact_validity` : fact_id -> (valid_from, valid_to) des faits sources ; un élément
    observé sans dates reprend celles de ses faits quand elles concordent."""
    warnings: list[str] = []
    facts = known.facts
    today = today or datetime.now(UTC).date()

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

    prefixes = tuple(_expectations().get("competitor_field_prefixes", []))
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
            valid_from, valid_to = _date(item["valid_from"]), _date(item["valid_to"])
            if not (valid_from or valid_to) and fact_validity:
                valid_from, valid_to, note = _validity_from_facts(refs, fact_validity)
                if note:
                    warnings.append(f"{name}.{item['field']} : {note}")
            observed.append(
                {
                    "field": _field(item["field"]),
                    "value": item["value_text"],
                    "fact_refs": refs,
                    "valid_from": valid_from,
                    "valid_to": valid_to,
                    "is_current": _is_current(valid_from, valid_to, today),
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
        notes = list(module["notes"])
        if name == "competitors_and_market" and prefixes:
            for entry in observed + inferred:
                if not entry["field"].startswith(prefixes):
                    note = (
                        f"{entry['field']} : type de concurrent non précisé (direct / indirect / inspiration)"
                    )
                    notes.append(note)
                    warnings.append(f"competitors_and_market.{note}")
        modules[name] = {
            "status": module["status"],
            "observed": observed,
            "inferred": inferred,
            "contradiction_refs": [],
            "notes": notes,
        }

    contradictions = []
    covered: set[frozenset[str]] = set()
    for ctr in data["contradictions"]:
        refs = keep(ctr["fact_ids"])
        if len(refs) < 2:
            warnings.append("Contradiction écartée : moins de deux faits valides")
            continue
        covered.add(frozenset(refs))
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
    # Une contradiction détectée par le système ne disparaît jamais, même si l'agent l'a omise.
    for group_id, ids in (system_contradictions or {}).items():
        refs = list(dict.fromkeys(ids))
        if len(refs) < 2 or any(frozenset(refs) <= c for c in covered):
            continue
        contradictions.append(
            {
                "group_id": group_id,
                "fact_refs": refs,
                "description": "Contradiction détectée par le système entre faits sources",
                "proposed_rule": None,
                "resolution_status": "unresolved",
                "retained_fact_ref": None,
            }
        )
    for ctr in contradictions:
        refs = set(ctr["fact_refs"])
        for module in modules.values():
            items = module["observed"] + module["inferred"]
            if any(refs & set(i["fact_refs"]) for i in items):
                module["contradiction_refs"].append(ctr["group_id"])

    entity = data["entity"]
    summary_refs = keep(entity["summary_fact_ids"])
    used.update(summary_refs)
    for aud in audiences:
        used.update(aud["fact_refs"])
    org_type = entity["organization_type"]
    gaps = [
        {
            "module": g["module"],
            "description": g["description"],
            "recommended_action": g["recommended_action"],
            "suggested_query": g["suggested_query"],
        }
        for g in data["gaps"]
    ]
    gaps += list(extra_gaps or [])
    gaps += _missing_field_gaps(modules, org_type, gaps)
    max_questions = _expectations().get("max_questions_for_user", 5)
    service_questions = list(extra_questions or []) + _missing_field_questions(modules, org_type)
    questions = list(
        dict.fromkeys(q.strip() for q in service_questions + data["questions_for_user"] if q.strip())
    )
    if len(questions) > max_questions:
        warnings.append(f"{len(questions) - max_questions} question(s) à l'utilisateur au-delà du plafond")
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
            "fact_count": total_facts if total_facts is not None else len(facts),
            "facts_used": len(used),
            "module_completeness": _completeness(modules, org_type),
        },
        "contradictions": contradictions,
        "gaps": gaps,
        "questions_for_user": questions[:max_questions],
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
        if obj["origin"] == "observed" and not obj["fact_ids"]:
            errors.append(f"objectives[{i}] : objectif observé sans fact_id (sinon origin=inferred)")
        if not obj["rationale"].strip():
            errors.append(f"objectives[{i}] : objectif sans justification (rationale)")
    feature_keys = {f["key"] for f in data["feature_recommendations"]}
    for i, feat in enumerate(data["feature_recommendations"]):
        if not feat["user_need"].strip():
            errors.append(f"feature_recommendations[{i}] : fonctionnalité sans besoin utilisateur expliqué")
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
        if opp["feature_key"] and opp["feature_key"] not in feature_keys:
            errors.append(f"open_data_opportunities[{i}] : feature_key inconnue « {opp['feature_key']} »")
    return errors


def to_mobile_strategy(
    data: dict[str, Any], *, project_id: str, version: int, dna_ref: str, known: Known
) -> tuple[dict[str, Any], list[str]]:
    warnings: list[str] = []

    def keep(ids: list[str], pool: set[str]) -> list[str]:
        return [i for i in dict.fromkeys(ids) if i in pool]

    objective_ids: dict[str, str] = {}
    objectives = []
    for o in data["objectives"]:
        if not o["rationale"].strip():
            warnings.append(f"Objectif « {o['objective'][:60]} » écarté : sans justification")
            continue
        evidence = keep(o["fact_ids"], known.facts)
        origin = o["origin"]
        if origin == "observed" and not evidence:
            # Jamais d'objectif business inventé : sans fait, c'est au mieux une inférence justifiée.
            origin = "inferred"
            warnings.append(f"Objectif « {o['objective'][:60]} » requalifié en inféré : aucun fait valide")
        objective_ids[o["key"]] = new_id("obj")
        objectives.append(
            {
                "objective_id": objective_ids[o["key"]],
                "objective": o["objective"],
                "priority": o["priority"],
                "origin": origin,
                "audience_refs": keep(o["audience_ids"], known.audiences),
                "evidence_refs": evidence,
                "success_indicator": o["success_indicator"],
                "rationale": o["rationale"],
            }
        )
    if not objectives:
        raise AppError(ErrorCode.invalid_llm_output, "mobile_strategy : aucun objectif exploitable")
    features = []
    feature_ids: dict[str, str] = {}
    for feat in data["feature_recommendations"]:
        if not feat["section_type_candidates"]:
            warnings.append(f"Fonctionnalité « {feat['feature']} » écartée : aucun type de rubrique")
            continue
        if not feat["user_need"].strip():
            warnings.append(
                f"Fonctionnalité « {feat['feature']} » écartée : aucun besoin utilisateur expliqué"
            )
            continue
        priority = feat["priority"]
        if feat["content_available"] == "no" and priority != "low":
            priority = "low"
            warnings.append(f"Fonctionnalité « {feat['feature']} » ramenée en priorité basse : aucun contenu")
        feature_ids[feat["key"]] = new_id("feat")
        features.append(
            {
                "feature_id": feature_ids[feat["key"]],
                "feature": feat["feature"],
                "user_need": feat["user_need"],
                "business_value": feat["business_value"],
                "objective_refs": [objective_ids[k] for k in feat["objective_keys"] if k in objective_ids],
                "audience_refs": keep(feat["audience_ids"], known.audiences),
                "priority": priority,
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
            {
                "source_ref": o["source_id"],
                "use_case": o["use_case"],
                "feature_ref": feature_ids.get(o["feature_key"] or ""),
            }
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
        errors += _unknown(item["asset_ids"], known.assets, "asset_id (réutilisable)", where)
        if item["origin_type"] in ("existing", "adapted") and not (
            item["fact_ids"] and item["source_document_ids"]
        ):
            errors.append(f"{where} : contenu {item['origin_type']} sans fact_ids ET source_document_ids")
        if item["origin_type"] == "generated_proposal" and not (item["generation_disclosure"] or "").strip():
            errors.append(f"{where} : contenu généré sans generation_disclosure")
        if item["content_type"] == "event" and not (item["event"] and _event_start(item["event"]["start"])):
            errors.append(f"{where} : événement sans date de début valide (ISO 8601)")
    return errors


# -- contrôle heuristique des faits non sourcés ---------------------------------------------------------

_NUMBER = re.compile(r"\d+(?:[   ]\d{3})*(?:[.,]\d+)?")
_PROPER = re.compile(r"(?<![\w’'-])([A-ZÀ-ÖØ-Þ][\w’'-]{2,})")
_SENTENCE_END = ".!?:\n#-•|>"


def _norm_number(raw: str) -> str:
    text = re.sub(r"[\s  ]", "", raw).replace(",", ".")
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text.lstrip("0") or "0"


def numbers(text: str, *, min_digits: int = 2) -> set[str]:
    """Nombres normalisés (espaces de milliers retirés, virgule décimale = point, zéros inutiles retirés).
    Par défaut, les nombres d'un seul chiffre sont ignorés (puces, « 2 chambres » : trop de bruit)."""
    found = {_norm_number(m) for m in _NUMBER.findall(text or "")}
    return {n for n in found if len(n.replace(".", "")) >= min_digits}


def proper_nouns(text: str) -> list[str]:
    """Mots à majuscule hors début de phrase (heuristique : noms propres, marques, lieux)."""
    out = []
    for match in _PROPER.finditer(text or ""):
        before = text[: match.start()].rstrip(' \t*_"«(“')
        if not before or before[-1] in _SENTENCE_END:
            continue
        out.append(match.group(1))
    return list(dict.fromkeys(out))


def unsourced(text: str, corpus: str, *, names: bool) -> list[str]:
    """Éléments du texte absents du corpus de faits : nombres (prix, dates, chiffres) et, si `names`,
    noms propres. Contrôle volontairement prudent : il signale, il ne corrige pas."""
    corpus_numbers = numbers(corpus, min_digits=1)
    out = sorted(n for n in numbers(text) if n not in corpus_numbers)
    if names:
        lowered = corpus.lower()
        out += [w for w in proper_nouns(text) if w.lower() not in lowered]
    return out


def _event_start(value: str | None) -> str | None:
    """Date de début ISO 8601 → date-time valide ; une date seule devient le début de la journée."""
    if not value:
        return None
    text = value.strip()
    if _DATE.match(text):
        return f"{text}T00:00:00Z" if _date(text) else None
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    return text if parsed.tzinfo else text + "Z"


def _content_item(
    item: dict[str, Any],
    known: Known,
    fact_text: str,
    *,
    doc_text: str = "",
    language: str | None = None,
) -> tuple[dict[str, Any] | None, list[str]]:
    label = f"Contenu « {item['title'][:60]} »"
    facts = [i for i in dict.fromkeys(item["fact_ids"]) if i in known.facts]
    docs = [i for i in dict.fromkeys(item["source_document_ids"]) if i in known.documents]
    origin = item["origin_type"]
    if origin in ("existing", "adapted") and not (facts and docs):
        return None, [f"{label} écarté : {origin} sans fait ni document valides"]
    disclosure = (item["generation_disclosure"] or "").strip() or None
    if origin == "generated_proposal" and not disclosure:
        return None, [f"{label} écarté : généré sans mention de génération"]
    warnings: list[str] = []
    out: dict[str, Any] = {
        "content_id": new_id("cnt"),
        "content_type": item["content_type"],
        "origin_type": origin,
        "title": item["title"][:200],
        "summary": (item["summary"] or None) and item["summary"][:400],
        "body": item["body_markdown"],
        "body_format": "markdown",
        "language": language,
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

    def flag(note: str) -> None:
        out["status"] = "needs_review"
        out["editorial_notes"].append(note)
        warnings.append(f"{label} à relire : {note}")

    text = "\n".join(t for t in (item["title"], item["summary"], item["body_markdown"]) if t)
    if origin == "generated_proposal":
        # Un contenu généré n'introduit aucun fait : nombres, dates et noms propres doivent venir des faits.
        missing = unsourced(text, fact_text, names=True)
    else:
        missing = unsourced(text, fact_text + "\n" + doc_text, names=False)
    if missing:
        flag("éléments absents des faits fournis : " + ", ".join(missing[:10]))
    if item["event"]:
        ev = item["event"]
        start = _event_start(ev["start"])
        if start is None:
            return None, [*warnings, f"{label} écarté : événement sans date de début valide"]
        end = _event_start(ev["end"]) if ev["end"] else None
        out["event"] = {
            "start": start,
            "end": end,
            "all_day": ev["all_day"] or bool(_DATE.match(ev["start"].strip())),
            "location_content_ref": None,
            "registration_url": ev["registration_url"],
        }
    if item["offer"]:
        of = item["offer"]
        price = None
        if of["price_amount"] is not None and of["currency"]:
            amount = _norm_number(f"{of['price_amount']}")
            if amount in numbers(fact_text, min_digits=1):
                price = {"amount": of["price_amount"], "currency": of["currency"], "conditions": None}
            else:
                flag(f"prix {of['price_amount']} {of['currency']} absent des faits : retiré")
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
    return out, warnings


def to_content_package(
    data: dict[str, Any],
    *,
    project_id: str,
    version: int,
    known: Known,
    fact_text: str,
    doc_text: str = "",
    language: str | None = None,
    target_sections: list[str] | None = None,
) -> tuple[dict[str, Any], list[str]]:
    """`fact_text` : valeurs des faits fournis (corpus du contrôle des contenus générés) ; `doc_text` :
    extraits de documents fournis (corpus supplémentaire pour les contenus existing / adapted).
    `target_sections` : rubriques cibles de la stratégie ; une rubrique restée sans contenu reçoit une
    lacune explicite calculée par le service (après le contrôle de schéma des items)."""
    warnings: list[str] = []
    items = []
    for raw in data["items"]:
        item, more = _content_item(raw, known, fact_text, doc_text=doc_text, language=language)
        warnings += more
        if item:
            items.append(item)
    categories: dict[str, dict[str, Any]] = {}
    for item in items:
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
    for gap in _empty_section_gaps(package, target_sections or []):
        package["gaps"].append(gap)
        warnings.append(gap["description"])
    return package, warnings


def _empty_section_gaps(package: dict[str, Any], sections: list[str]) -> list[dict[str, Any]]:
    """Lacune pour chaque rubrique cible sans contenu des types qui l'alimentent
    (config/context.json `section_content_types`), sauf si l'agent l'a déjà signalée."""
    cfg = get_settings().config["context"]
    mapping: dict[str, list[str]] = cfg.get("section_content_types", {})
    present = {i["content_type"] for i in package["items"]}
    flagged = {g["section_type"] for g in package["gaps"]}
    out = []
    for section in dict.fromkeys(sections):
        types = mapping.get(section)
        if not types or section in flagged or present & set(types):
            continue
        out.append(
            {
                "description": f"Rubrique « {section} » sans contenu ({' / '.join(types)}) : "
                "aucun contenu source ni proposition retenue (lacune calculée par le service)",
                "section_type": section,
                "proposed_action": cfg.get("empty_section_action", "leave_section_out"),
            }
        )
    return out


def _section_types() -> set[str]:
    from app.contracts.schema_registry import _load  # noqa: PLC0415

    return set(_load()[1]["common"]["$defs"]["SectionType"]["enum"])


def _raise_if_invalid(name: str, doc: dict[str, Any]) -> None:
    errors = validate(name, doc)
    if errors:
        raise AppError(ErrorCode.schema_validation, f"{name} invalide : " + " ; ".join(errors[:5]))
