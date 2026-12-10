"""P06 — rappel de l'extraction mécanique sur 3 pages annotées, citations vérifiées, rejet des citations
inventées, normalisation à la création du fait."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from app.contracts.schema_registry import validate
from app.services.fact_builder import FactBuilder
from app.services.mechanical import extract

FIXTURES = Path(__file__).parent / "fixtures"
EXPECTED = json.loads((FIXTURES / "expected.json").read_text(encoding="utf-8"))
PAGES = [k for k in EXPECTED if k.endswith(".html")]


def document(name: str) -> dict:
    return {
        "document_id": "doc_01TESTEXTRACTION000000000",
        "source_id": "src_01TESTEXTRACTION000000000",
        "url": f"https://exemple.fr/{name}",
        "final_url": f"https://exemple.fr/{name}",
        "retrieved_at": "2026-12-10T10:00:00Z",
        "language": "fr",
    }


def metadata(html: str) -> dict:
    meta = {"title": re.search(r"<title>(.*?)</title>", html).group(1), "language": "fr"}
    for key, value in re.findall(r'<meta (?:name|property)="([^"]+)" content="([^"]*)"', html):
        meta[key] = value
    return meta


def mechanical(name: str) -> list[dict]:
    html = (FIXTURES / name).read_text(encoding="utf-8")
    meta = metadata(html)
    result = extract(
        document=document(name),
        html=html,
        metadata_file_text=json.dumps({"metadata": meta}, ensure_ascii=False),
        metadata=meta,
        builder=FactBuilder("prj_01TESTEXTRACTION000000000", "Entité"),
        max_assets=10,
    )
    return result.facts


@pytest.mark.parametrize("page", PAGES)
def test_mechanical_recall_and_verified_quotes(page):
    facts = mechanical(page)
    expected = EXPECTED[page]
    found = 0
    for family, predicate, normalized in expected:
        hits = [f for f in facts if f["family"] == family and f["predicate"] == predicate]
        if normalized is not None:
            hits = [f for f in hits if f["normalized_value"] == normalized]
        found += bool(hits)
    recall = found / len(expected)
    assert recall >= 0.8, f"{page} : rappel {recall:.2f}"
    for fact in facts:  # 0 fait observé sans citation vérifiée, tous conformes au schéma
        assert fact["evidence"][0]["quote_verified"] is True
        assert validate("knowledge-fact", fact) == []


def test_opening_hours_from_json_ld_are_normalized():
    hours = [f for f in mechanical("hotel.html") if f["predicate"] == "opening_hours"]
    assert hours and "07:00-23:00" in hours[0]["value"]


def chunk(text: str) -> dict:
    return {"chunk_id": "chk_x", "start": 100, "text": text, "heading_path": ["Contact"]}


ITEM = {
    "family": "contact",
    "predicate": "phone",
    "value_type": "phone",
    "subject_label": None,
    "subject_type": "target_entity",
    "language": "fr",
    "unit": None,
    "valid_from": None,
    "valid_to": None,
    "sensitivity": "public",
}


def test_invented_quote_is_rejected_and_real_quote_normalized():
    builder = FactBuilder("prj_01TESTEXTRACTION000000000", "Entité", prompt_version="fact_extractor@1")
    text = "Réservations au 04 95 25 00 00, tous les jours."
    invented = builder.from_llm(
        {**ITEM, "value_text": "04 95 99 99 99", "quote": "appelez le 04 95 99 99 99"},
        document=document("x"),
        chunk=chunk(text),
    )
    assert invented is None
    fact = builder.from_llm(
        {**ITEM, "value_text": "04 95 25 00 00", "quote": "réservations  au 04 95 25 00 00"},
        document=document("x"),
        chunk=chunk(text),
    )
    assert fact["normalized_value"] == "+33495250000"
    assert fact["evidence"][0]["start_offset"] == 100 and fact["evidence"][0]["quote_verified"]
    assert fact["provenance"][0]["agent_prompt_version"] == "fact_extractor@1"


def test_asset_urls_with_braces_or_accents_are_valid_uris():
    html = '<html><body><img src="https://media.cdnws.com/_i/1/fb{630}-99/pâte.jpg" alt="x"></body></html>'
    result = extract(
        document=document("x.html"),
        html=html,
        metadata_file_text="{}",
        metadata={"og:image": "https://exemple.fr/images/gâteau 1.jpg"},
        builder=FactBuilder("prj_01TESTEXTRACTION000000000", "Entité"),
        max_assets=10,
    )
    urls = [a["source_url"] for a in result.assets]
    assert "https://media.cdnws.com/_i/1/fb%7B630%7D-99/p%C3%A2te.jpg" in urls
    assert "https://exemple.fr/images/g%C3%A2teau%201.jpg" in urls
