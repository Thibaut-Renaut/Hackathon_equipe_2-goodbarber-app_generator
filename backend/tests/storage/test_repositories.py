"""Dépôts : validation, requêtes, mise à jour par statut (jamais de suppression)."""

from __future__ import annotations

import copy

import pytest
from kit_helpers import example_path, load_json

from app.core.errors import AppError, ErrorCode
from app.storage.repositories import DocumentRepository, FactRepository, SourceRepository


@pytest.fixture
def facts(sessions) -> FactRepository:
    return FactRepository(sessions)


def fact(fact_id: str, **changes) -> dict:
    base = copy.deepcopy(load_json(example_path("knowledge-fact")))
    base["fact_id"] = fact_id
    base.update(changes)
    return base


def test_add_get_exists_query(facts):
    facts.add_many([fact("fact_a"), fact("fact_b")])
    assert facts.get("fact_a")["fact_id"] == "fact_a"
    assert facts.exists(["fact_a", "fact_zzz"]) == {"fact_a": True, "fact_zzz": False}
    family = fact("fact_a")["family"]
    assert len(facts.query("prj_demo", families=[family])) == 2
    assert facts.query("prj_demo", families=["legal" if family != "legal" else "other"]) == []


def test_invalid_fact_is_refused(facts):
    bad = fact("fact_bad")
    bad.pop("evidence")
    with pytest.raises(AppError) as exc:
        facts.add_many([bad])
    assert exc.value.code == ErrorCode.schema_validation
    assert facts.exists(["fact_bad"]) == {"fact_bad": False}


def test_duplicate_fact_id_is_refused(facts):
    facts.add_many([fact("fact_a")])
    with pytest.raises(AppError):
        facts.add_many([fact("fact_a")])


def test_update_status_never_deletes(facts):
    facts.add_many([fact("fact_a")])
    before = facts.get("fact_a")
    updated = facts.update_status("fact_a", verification_status="rejected", notes=["doublon"])
    assert updated["verification_status"] == "rejected"
    assert facts.exists(["fact_a"]) == {"fact_a": True}
    assert facts.get("fact_a")["value"] == before["value"]  # le contenu observé est intact
    assert facts.query("prj_demo") == []  # exclu par défaut, pas supprimé
    assert len(facts.query("prj_demo", exclude_status=())) == 1


def test_update_status_refuses_content_fields_and_invalid_values(facts):
    facts.add_many([fact("fact_a")])
    with pytest.raises(AppError, match="non modifiables"):
        facts.update_status("fact_a", value="autre chose")
    with pytest.raises(AppError) as exc:
        facts.update_status("fact_a", verification_status="peut-être")
    assert exc.value.code == ErrorCode.schema_validation


def test_min_confidence_filter(facts):
    scored = fact("fact_c", confidence={"score": 0.9, "factors": []})
    facts.add_many([fact("fact_a", confidence=None), scored])
    assert [f["fact_id"] for f in facts.query("prj_demo", min_confidence=0.5)] == ["fact_c"]


def test_documents_and_sources(sessions):
    docs = DocumentRepository(sessions)
    document = load_json(example_path("source-document"))
    docs.upsert("prj_demo", document)
    assert docs.get(document["document_id"]) == document
    assert len(docs.list("prj_demo", status=document["status"])) == 1

    sources = SourceRepository(sessions)
    entry = load_json(example_path("source-registry"))["sources"][0]
    sources.upsert("prj_demo", entry)
    sources.upsert("prj_demo", {**entry, "status": "rejected"})
    assert [s["status"] for s in sources.list("prj_demo")] == ["rejected"]
    with pytest.raises(AppError):
        sources.upsert("prj_demo", {"source_id": "src_x"})
