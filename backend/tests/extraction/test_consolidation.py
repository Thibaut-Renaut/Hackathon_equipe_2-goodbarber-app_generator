"""P06 — consolidation : doublons sans suppression, corroboration multi-sources, contradictions, horaires
été / hiver, faits périmés, score de confiance explicable."""

from __future__ import annotations

from datetime import date
from itertools import count

from app.contracts.schema_registry import validate
from app.core.config import get_settings
from app.services.consolidation import Consolidator
from app.services.fact_builder import FactBuilder

SOURCES = [
    {"source_id": "src_off", "officiality": "confirmed_official", "source_type": "official_website"},
    {"source_id": "src_tp", "officiality": "third_party", "source_type": "directory"},
    {"source_id": "src_od", "officiality": "third_party", "source_type": "open_data"},
]
_n = count()


def fact(predicate, value, value_type="text", source="src_off", family="identity", **kw):
    builder = FactBuilder("prj_01TESTCONSOLIDATION0000000", "Entité")
    doc = {
        "document_id": f"doc_{next(_n)}",
        "source_id": source,
        "url": "https://exemple.fr/",
        "retrieved_at": "2026-12-10T10:00:00Z",
    }
    return builder.observed(
        document=doc,
        family=family,
        predicate=predicate,
        value=value,
        value_type=value_type,
        quote=str(value),
        offsets=(0, len(str(value))),
        method="llm",
        **kw,
    )


def run(facts):
    policy = get_settings().config["review_policy"]
    return Consolidator(policy, SOURCES, today=date(2026, 12, 10)).run(facts)


def test_duplicates_kept_and_corroborated_only_across_sources():
    a = fact("phone", "04 95 00 00 00", "phone", family="contact")
    b = fact("phone", "+33 4 95 00 00 00", "phone", source="src_tp", family="contact")
    c = fact("phone", "0495000000", "phone", family="contact")  # même source que a
    result = run([b, a, c])
    out = result.facts
    assert len(out) == 3  # rien n'est supprimé
    assert out[a["fact_id"]]["duplicate_of"] is None  # tête = source officielle
    assert out[b["fact_id"]]["duplicate_of"] == a["fact_id"] == out[c["fact_id"]]["duplicate_of"]
    assert set(out[a["fact_id"]]["corroborated_by"]) == {b["fact_id"], c["fact_id"]}
    assert out[a["fact_id"]]["verification_status"] == "corroborated"
    solo = run([fact("slogan", "Cap au sud"), fact("slogan", "Cap au sud !")])
    head = next(f for f in solo.facts.values() if f["duplicate_of"] is None)
    assert head["verification_status"] == "unverified"  # même source : pas une corroboration
    for f in out.values():
        assert validate("knowledge-fact", f) == []


def test_contradiction_on_single_valued_predicate_with_proposal():
    official = fact("star_rating", "3 étoiles")
    third = fact("star_rating", "4 étoiles", source="src_tp")
    result = run([third, official])
    assert len(result.contradictions) == 1
    group = result.contradictions[0]
    assert (
        group["proposed_fact_id"] == official["fact_id"] and group["proposal_reason"] == "source officielle"
    )
    for f in result.facts.values():
        assert f["verification_status"] == "disputed" and f["contradiction_group_id"].startswith("ctr_")
        assert validate("knowledge-fact", f) == []


def test_summer_and_winter_hours_are_not_contradictory_but_overlapping_ones_are():
    summer = fact(
        "opening_hours",
        "lundi au dimanche 8h-22h",
        "opening_hours",
        family="opening_hours",
        valid_from="2026-06-01",
        valid_to="2026-09-30",
    )
    winter = fact(
        "opening_hours",
        "lundi au dimanche 9h-18h",
        "opening_hours",
        family="opening_hours",
        valid_from="2026-10-01",
        valid_to="2027-05-31",
    )
    assert run([summer, winter]).contradictions == []
    other = fact(
        "opening_hours",
        "lundi au vendredi 10h-19h",
        "opening_hours",
        family="opening_hours",
        source="src_tp",
        valid_from="2026-11-01",
        valid_to="2027-01-31",
    )
    assert len(run([summer, winter, other]).contradictions) == 1


def test_outdated_and_confidence_factors():
    old = fact("event_date", "Fête du port", valid_from="2025-07-01", valid_to="2025-07-02", family="events")
    official = fact("legal_or_brand_name", "Hôtel du Golfe")
    corroborated = fact("legal_or_brand_name", "HOTEL DU GOLFE", source="src_od")
    result = run([old, official, corroborated])
    assert result.facts[old["fact_id"]]["verification_status"] == "outdated" and result.outdated == 1
    conf = result.facts[official["fact_id"]]["confidence"]
    factors = {f["factor"]: f["value"] for f in conf["factors"]}
    assert factors["open_data_match"] == 1.0 and factors["corroboration"] == 0.7
    assert conf["score"] > result.facts[old["fact_id"]]["confidence"]["score"]
    summary = result.summary()
    assert summary["duplicates"] == 1 and summary["unique_facts"] == 2


def test_consolidation_is_replayable():
    a, b = fact("star_rating", "3"), fact("star_rating", "4", source="src_tp")
    first = run([a, b])
    second = run(list(first.facts.values()))
    assert [f["verification_status"] for f in second.facts.values()] == ["disputed", "disputed"]
    assert len(second.contradictions) == 1
