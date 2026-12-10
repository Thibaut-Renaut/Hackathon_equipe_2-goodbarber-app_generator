"""Données de test P08 : faits minimaux, sorties LLM valides et faux fournisseurs."""

from __future__ import annotations

import copy
from typing import Any

from app.core.errors import AppError, ErrorCode
from app.providers.base import ScrapeResult, SearchHit

MODULES = [
    "identity",
    "activity_and_offerings",
    "locations_and_contact",
    "audiences",
    "positioning_and_value_proposition",
    "brand_personality_and_voice",
    "digital_presence",
    "content_inventory",
    "history_and_events",
    "competitors_and_market",
    "business_goals",
    "operational_information",
]


def fact(
    fact_id: str,
    family: str,
    value: Any,
    *,
    status: str = "unverified",
    doc: str = "doc_home",
    confidence: float | None = None,
    group: str | None = None,
    duplicate_of: str | None = None,
) -> dict[str, Any]:
    return {
        "fact_id": fact_id,
        "family": family,
        "predicate": f"{family}_value",
        "value": value,
        "verification_status": status,
        "provenance": [{"canonical_url": "https://exemple.fr/", "extraction_method": "llm"}],
        "evidence": [{"document_id": doc}],
        "confidence": {"score": confidence} if confidence is not None else None,
        "contradiction_group_id": group,
        "duplicate_of": duplicate_of,
    }


def empty_module(status: str = "not_found") -> dict[str, Any]:
    return {"status": status, "observed": [], "inferred": [], "notes": []}


def dna_output(**modules: dict[str, Any]) -> dict[str, Any]:
    return {
        "entity": {
            "primary_name": "Hôtel Les Jardins",
            "aliases": [],
            "organization_type": "business",
            "sector_labels": ["hôtellerie"],
            "one_line_summary": "Hôtel familial à Porticcio",
            "summary_fact_ids": ["fact_name"],
        },
        "audiences": [],
        "modules": {name: copy.deepcopy(modules.get(name, empty_module())) for name in MODULES},
        "contradictions": [],
        "gaps": [],
        "questions_for_user": [],
    }


def observed(field: str, value: str, *ids: str, valid_from=None, valid_to=None) -> dict[str, Any]:
    return {
        "field": field,
        "value_text": value,
        "fact_ids": list(ids),
        "valid_from": valid_from,
        "valid_to": valid_to,
    }


def inferred(field: str, value: str, reason: str, *ids: str) -> dict[str, Any]:
    return {
        "field": field,
        "value_text": value,
        "reason": reason,
        "fact_ids": list(ids),
        "self_confidence": 0.6,
    }


def registry(*sources: dict[str, Any]) -> dict[str, Any]:
    return {
        "entity_resolution": {"status": "probable", "primary_name": "Hôtel Les Jardins"},
        "sources": list(sources),
    }


def source(
    source_id: str, url: str, domain: str, source_type: str = "official_website", **extra: Any
) -> dict:
    return {
        "source_id": source_id,
        "url": url,
        "domain": domain,
        "source_type": source_type,
        "status": "qualified",
        "relevance": 1.0,
        "relevance_reason": "test",
        "display_name": None,
        "open_data": None,
        **extra,
    }


def content_item(**overrides: Any) -> dict[str, Any]:
    item = {
        "content_type": "room",
        "origin_type": "adapted",
        "title": "Chambre Mer",
        "summary": "Vue sur le golfe",
        "body_markdown": "Chambre avec vue sur le golfe.",
        "category_label": "Chambres",
        "fact_ids": ["fact_room"],
        "source_document_ids": ["doc_home"],
        "asset_ids": [],
        "event": None,
        "offer": None,
        "place": None,
        "contact_points": [],
        "generation_disclosure": None,
    }
    item.update(overrides)
    return item


class FakeSearcher:
    def __init__(self, provider: str, urls: list[str]) -> None:
        self.provider, self.urls = provider, urls
        self.queries: list[str] = []

    async def search(self, query: str, *, max_results: int, ctx: Any) -> list[SearchHit]:
        assert ctx.node_id == "gap_filler"
        self.queries.append(query)
        return [
            SearchHit(
                url=u, title=None, snippet=None, score=None, provider=self.provider, query=query, rank=i + 1
            )
            for i, u in enumerate(self.urls[:max_results])
        ]


class FakeCrawler:
    name = "firecrawl"

    def __init__(self, pages: dict[str, str]) -> None:
        self.pages = pages
        self.scraped: list[str] = []

    async def scrape(self, url: str, *, ctx: Any) -> ScrapeResult:
        assert ctx.node_id == "gap_filler"
        self.scraped.append(url)
        if url not in self.pages:
            raise AppError(ErrorCode.not_found, f"404 {url}", False, "firecrawl")
        return ScrapeResult(
            url=url,
            final_url=url,
            status_code=200,
            html=f"<p>{self.pages[url]}</p>",
            markdown=self.pages[url],
            links=[],
            metadata={"title": "page", "language": "fr"},
            provider="firecrawl",
            duration_ms=1,
        )
