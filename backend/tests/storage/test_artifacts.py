"""ArtifactStore : validation, versions immuables, intégrité, round-trip de chaque exemple."""

from __future__ import annotations

import json

import pytest
from kit_helpers import example_path

from app.core.errors import AppError, ErrorCode
from app.storage.artifacts import ArtifactStore, schema_for


@pytest.fixture
def store(sessions, tmp_path) -> ArtifactStore:
    return ArtifactStore(sessions, root=tmp_path / "data")


def example(artifact_type: str) -> dict:
    return json.loads(example_path(schema_for(artifact_type)).read_text(encoding="utf-8"))


def test_every_artifact_example_round_trips(store):
    for artifact_type in store.types:
        doc = example(artifact_type)
        project_id = doc.get("project_id", "prj_demo")
        ref = store.save(project_id, artifact_type, doc)
        assert ref == f"{artifact_type}:v1"
        assert store.load(ref, project_id) == doc


def test_invalid_artifact_is_refused_with_readable_message(store):
    doc = example("business_dna")
    doc.pop("schema_version")
    with pytest.raises(AppError) as exc:
        store.save("prj_demo", "business_dna", doc)
    assert exc.value.code == ErrorCode.schema_validation
    assert "schema_version" in exc.value.message
    assert store.latest("prj_demo", "business_dna") is None


def test_versions_are_immutable(store, tmp_path):
    first = example("business_dna")
    second = {**first, "schema_version": first["schema_version"]}
    ref1 = store.save("prj_demo", "business_dna", first)
    ref2 = store.save("prj_demo", "business_dna", second)
    assert (ref1, ref2) == ("business_dna:v1", "business_dna:v2")
    assert store.list_versions("prj_demo", "business_dna") == [ref1, ref2]
    assert store.latest("prj_demo", "business_dna") == ref2
    assert store.load(ref1, "prj_demo") == first


def test_tampered_file_is_detected(store, tmp_path):
    ref = store.save("prj_demo", "business_dna", example("business_dna"))
    path = tmp_path / "data" / "projects" / "prj_demo" / "artifacts" / "business_dna" / "v1.json"
    path.write_text(path.read_text(encoding="utf-8").replace("2.0.0", "9.9.9"), encoding="utf-8")
    with pytest.raises(AppError, match="altéré"):
        store.load(ref, "prj_demo")


def test_status_changes_without_touching_content(store):
    doc = example("business_dna")
    ref = store.save("prj_demo", "business_dna", doc)
    store.set_status(ref, "prj_demo", "approved")
    assert store.status(ref, "prj_demo") == "approved"
    assert store.load(ref, "prj_demo") == doc


def test_unknown_type_and_missing_ref(store):
    with pytest.raises(AppError):
        store.save("prj_demo", "not_a_type", {})
    with pytest.raises(AppError) as exc:
        store.load("business_dna:v7", "prj_demo")
    assert exc.value.code == ErrorCode.not_found


def test_project_mismatch_is_refused(store):
    with pytest.raises(AppError, match="project_id"):
        store.save("prj_other", "business_dna", example("business_dna"))
