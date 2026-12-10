"""Contrats : chaque exemple valide passe jsonschema ET se charge dans le modèle Pydantic généré ;
chaque cas invalide est rejeté par le registre de schémas."""

from __future__ import annotations

import pytest
from kit_helpers import EXAMPLES, SCHEMAS, apply_patch, example_path, load_json

from app.contracts.generated.index import ROOT_MODELS
from app.contracts.generated.llm.index import ROOT_MODELS as LLM_ROOT_MODELS
from app.contracts.models import model_for
from app.contracts.schema_registry import schema_names, validate

CANONICAL = sorted(ROOT_MODELS)
LLM = sorted(LLM_ROOT_MODELS)
INVALID_CASES = load_json(EXAMPLES / "invalid_cases.json")["cases"]


def test_every_schema_has_a_generated_model():
    on_disk = {p.name.removesuffix(".schema.json") for p in SCHEMAS.glob("*.schema.json")} - {"common"}
    on_disk_llm = {p.name.removesuffix(".schema.json") for p in (SCHEMAS / "llm").glob("*.schema.json")}
    assert set(CANONICAL) == on_disk, "Relancer scripts/gen_contracts.py"
    assert set(LLM) == on_disk_llm, "Relancer scripts/gen_contracts.py"
    assert set(schema_names()) == on_disk | on_disk_llm | {"common"}


@pytest.mark.parametrize("schema", CANONICAL)
def test_valid_example_passes_jsonschema_and_pydantic(schema):
    doc = load_json(example_path(schema))
    assert validate(schema, doc) == []
    model_for(schema).model_validate(doc)


@pytest.mark.parametrize("schema", LLM)
def test_llm_example_passes_jsonschema_and_pydantic(schema):
    doc = load_json(EXAMPLES / "llm" / f"{schema}.json")
    assert validate(schema, doc) == []
    model_for(schema).model_validate(doc)


@pytest.mark.parametrize("case", INVALID_CASES, ids=[c["id"] for c in INVALID_CASES])
def test_invalid_case_is_rejected(case):
    schema = case["schema"].removeprefix("llm/")  # invalid_cases.json note « llm/llm-… » pour les schémas LLM
    doc = apply_patch(load_json(example_path(schema)), case["patch"])
    assert validate(schema, doc), f"Doit être rejeté : {case['rule']}"


def test_unknown_schema_raises():
    with pytest.raises(KeyError):
        validate("does-not-exist", {})
