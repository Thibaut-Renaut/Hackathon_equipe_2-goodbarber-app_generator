"""Consolidation (P06) : doublons, contradictions, confiance. Déterministe, sans IA, sans suppression.

- Deduplicator : même sujet + prédicat + valeur normalisée (ou forme canonique du texte) ⇒ un fait « tête »
  garde la preuve la plus forte ; les autres pointent dessus (`duplicate_of`) et la tête liste ses
  corroborations (`corroborated_by`). Corroboré (`corroborated`) seulement si ≥ 2 SOURCES distinctes.
- ContradictionDetector : prédicats à valeur unique (`config/review_policy.json` → `single_valued_predicates`)
  avec des valeurs différentes sur des périodes qui se recouvrent ⇒ groupe `ctr_*`, faits `disputed`, règle de
  résolution PROPOSÉE en note (source officielle > open data > tierce, puis plus récent).
  Horaires : contradiction si mêmes jours, heures différentes ET périodes qui se recouvrent (été ≠ hiver).
- ConfidenceEvaluator : facteurs et poids de `config/review_policy.json` ; jamais un score déclaré par un LLM.
- Faits dont `valid_to` est passé ⇒ `outdated`.
"""

from __future__ import annotations

import hashlib
import json
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from typing import Any

from app.services.normalizer import canonical_text

OFFICIALITY = {"confirmed_official": 1.0, "likely_official": 0.8, "third_party": 0.5, "unknown": 0.3}
SOURCE_RANK = {"official": 0, "open_data": 1, "third_party": 2}


def _key(fact: dict[str, Any]) -> str:
    value = fact.get("normalized_value")
    if value is None:
        raw = fact["value"]
        value = canonical_text(json.dumps(raw, ensure_ascii=False)) if raw is not None else ""
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


def _source_id(fact: dict[str, Any]) -> str | None:
    return fact["provenance"][0]["source_id"] if fact["provenance"] else None


def _period(fact: dict[str, Any]) -> tuple[date, date]:
    start = date.fromisoformat(fact["valid_from"]) if fact.get("valid_from") else date.min
    end = date.fromisoformat(fact["valid_to"]) if fact.get("valid_to") else date.max
    return start, end


def _overlap(a: dict[str, Any], b: dict[str, Any]) -> bool:
    (s1, e1), (s2, e2) = _period(a), _period(b)
    return s1 <= e2 and s2 <= e1


@dataclass
class ConsolidationResult:
    facts: dict[str, dict[str, Any]]  # fact_id → fait mis à jour (champs modifiables seulement)
    duplicates: int = 0
    corroborated: int = 0
    outdated: int = 0
    contradictions: list[dict[str, Any]] = field(default_factory=list)

    def summary(self) -> dict[str, Any]:
        by_family: dict[str, int] = defaultdict(int)
        for fact in self.facts.values():
            if fact.get("duplicate_of") is None:
                by_family[fact["family"]] += 1
        scores = [f["confidence"]["score"] for f in self.facts.values() if f.get("confidence")]
        return {
            "facts": len(self.facts),
            "unique_facts": sum(by_family.values()),
            "facts_by_family": dict(sorted(by_family.items(), key=lambda kv: -kv[1])),
            "duplicates": self.duplicates,
            "corroborated": self.corroborated,
            "outdated": self.outdated,
            "contradictions": self.contradictions,
            "mean_confidence": round(sum(scores) / len(scores), 3) if scores else None,
        }


class Consolidator:
    def __init__(
        self, policy: dict[str, Any], sources: list[dict[str, Any]], today: date | None = None
    ) -> None:
        self.weights: dict[str, float] = policy["confidence_weights"]
        self.method_scores: dict[str, float] = policy["extraction_method_scores"]
        self.single_valued = set(policy.get("single_valued_predicates", []))
        self.sources = {s["source_id"]: s for s in sources}
        self.today = today or datetime.now(UTC).date()

    # -- sources
    def _kind(self, fact: dict[str, Any]) -> str:
        source = self.sources.get(_source_id(fact) or "", {})
        if source.get("source_type") == "open_data":
            return "open_data"
        if source.get("officiality") in ("confirmed_official", "likely_official"):
            return "official"
        return "third_party"

    def _strength(self, fact: dict[str, Any]) -> tuple[Any, ...]:
        method = fact["provenance"][0]["extraction_method"] if fact["provenance"] else "llm"
        return (SOURCE_RANK[self._kind(fact)], -self.method_scores.get(method, 0.5), fact["fact_id"])

    # -- étapes
    def run(self, facts: list[dict[str, Any]]) -> ConsolidationResult:
        result = ConsolidationResult({f["fact_id"]: dict(f) for f in facts})
        current = result.facts
        for fact in current.values():
            fact.update(duplicate_of=None, corroborated_by=[], contradiction_group_id=None)
            if fact["verification_status"] in ("corroborated", "disputed"):
                fact["verification_status"] = "unverified"  # recalculé ci-dessous (consolidation rejouable)
        self._deduplicate(result)
        self._contradictions(result)
        for fact in current.values():
            expired = bool(fact.get("valid_to")) and date.fromisoformat(fact["valid_to"]) < self.today
            if expired and fact["verification_status"] not in ("human_verified", "rejected"):
                fact["verification_status"] = "outdated"
                result.outdated += 1
            fact["confidence"] = self.confidence(fact, current)
        return result

    def _deduplicate(self, result: ConsolidationResult) -> None:
        groups: dict[tuple[str, str, str], list[dict[str, Any]]] = defaultdict(list)
        for fact in result.facts.values():
            if fact["fact_kind"] == "observed" and fact["verification_status"] != "rejected":
                groups[(fact["subject"]["entity_id"], fact["predicate"], _key(fact))].append(fact)
        for members in groups.values():
            if len(members) < 2:
                continue
            members.sort(key=self._strength)
            head, rest = members[0], members[1:]
            head["corroborated_by"] = [f["fact_id"] for f in rest]
            for fact in rest:
                fact["duplicate_of"] = head["fact_id"]
            result.duplicates += len(rest)
            if len({_source_id(f) for f in members}) >= 2 and head["verification_status"] == "unverified":
                head["verification_status"] = "corroborated"
                result.corroborated += 1

    def _conflict(self, a: dict[str, Any], b: dict[str, Any]) -> bool:
        if _key(a) == _key(b) or not _overlap(a, b):
            return False
        if a["predicate"] == "opening_hours" or a["value_type"] == "opening_hours":
            na, nb = a.get("normalized_value"), b.get("normalized_value")
            if not (isinstance(na, list) and isinstance(nb, list)):
                return False  # horaires non structurés : comparaison impossible, pas de faux positif
            days_a = {d for spec in na for d in spec["days"]}
            days_b = {d for spec in nb for d in spec["days"]}
            return bool(days_a & days_b)
        return True

    def _contradictions(self, result: ConsolidationResult) -> None:
        heads: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
        for fact in result.facts.values():
            if (
                fact["duplicate_of"] is None
                and fact["fact_kind"] == "observed"
                and fact["verification_status"] not in ("rejected", "human_verified")
                and (fact["predicate"] in self.single_valued or fact["value_type"] == "opening_hours")
            ):
                heads[(fact["subject"]["entity_id"], fact["predicate"])].append(fact)
        for (entity, predicate), members in heads.items():
            conflicting: set[str] = set()
            for i, first in enumerate(members):
                for other in members[i + 1 :]:
                    if self._conflict(first, other):
                        conflicting |= {first["fact_id"], other["fact_id"]}
            if not conflicting:
                continue
            group = [result.facts[i] for i in sorted(conflicting)]
            group.sort(key=self._strength)
            digest = hashlib.sha1(f"{entity}:{predicate}".encode()).hexdigest()[:16]
            group_id = f"ctr_{digest}"
            proposal = group[0]
            reason = {
                "official": "source officielle",
                "open_data": "open data officielle",
                "third_party": "source tierce la plus fiable",
            }[self._kind(proposal)]
            for fact in group:
                fact["contradiction_group_id"] = group_id
                fact["verification_status"] = "disputed"
                note = f"contradiction {group_id} : proposition de retenir {proposal['fact_id']} ({reason})"
                kept = [n for n in fact.get("notes", []) if not n.startswith("contradiction ")]
                fact["notes"] = [*kept, note]
            result.contradictions.append(
                {
                    "contradiction_group_id": group_id,
                    "predicate": predicate,
                    "fact_ids": [f["fact_id"] for f in group],
                    "values": [f["value"] for f in group],
                    "proposed_fact_id": proposal["fact_id"],
                    "proposal_reason": reason,
                }
            )

    def confidence(self, fact: dict[str, Any], facts: dict[str, dict[str, Any]]) -> dict[str, Any]:
        source = self.sources.get(_source_id(fact) or "", {})
        head = facts.get(fact.get("duplicate_of") or "", fact)
        family = [head] + [facts[i] for i in head.get("corroborated_by", []) if i in facts]
        distinct_sources = len({_source_id(f) for f in family})
        kinds = {self._kind(f) for f in family}
        method = fact["provenance"][0]["extraction_method"] if fact["provenance"] else "manual"
        verified = bool(fact["evidence"]) and all(e.get("quote_verified") for e in fact["evidence"])
        outdated = fact["verification_status"] == "outdated"
        values = {
            "source_officiality": 0.9
            if source.get("source_type") == "open_data"
            else OFFICIALITY.get(source.get("officiality", "unknown"), 0.3),
            "quote_verified": 1.0 if verified else 0.0,
            "corroboration": {1: 0.3, 2: 0.7}.get(distinct_sources, 1.0),
            "open_data_match": 1.0 if "open_data" in kinds else 0.0,
            "freshness": 0.2 if outdated else 1.0,
            "temporal_consistency": 0.3 if fact.get("contradiction_group_id") else 1.0,
            "extraction_method": self.method_scores.get(method, 0.5),
        }
        total = sum(self.weights.values())
        score = sum(self.weights[k] * v for k, v in values.items() if k in self.weights) / total
        return {
            "score": round(score, 3),
            "factors": [
                {"factor": k, "value": round(v, 3), "note": f"poids {self.weights.get(k, 0)}"}
                for k, v in values.items()
            ],
            "calibration_note": "heuristique P06 (config/review_policy.json), non calibrée",
        }
