"""P05 — découverte : fusion/dédoublonnage, liens sortants, règles d'officialité, homonymes, coverage."""

from __future__ import annotations

from typing import Any

import pytest

from app.contracts.schema_registry import validate
from app.core.errors import AppError, ErrorCode
from app.providers.base import ProviderCallContext, SearchHit
from app.services.discovery import (
    SourceDiscovery,
    build_registry,
    check_qualification,
    with_crawl_statuses,
)

OFFICIAL = "https://www.hotel-golfe.fr/"
INTAKE = {
    "urls": [OFFICIAL],
    "entity_name": "Hôtel du Golfe",
    "location_hint": "Ajaccio",
    "description": None,
}
LIMITS = {
    "max_queries_per_provider": {"exa": 2, "tavily": 2, "firecrawl_search": 2},
    "exa_related_search": False,
}
PLATFORMS = {"social_profile": ["facebook.com", "instagram.com"], "review_platform": ["tripadvisor.fr"]}


def hit(url: str, provider: str, query: str = "q", title: str = "t") -> SearchHit:
    return SearchHit(url=url, title=title, snippet="s", score=None, provider=provider, query=query, rank=1)


class FakeSearch:
    def __init__(self, provider: str, hits: list[SearchHit] | None = None, fail: bool = False) -> None:
        self.provider, self.hits, self.fail, self.calls = provider, hits or [], fail, 0

    async def search(self, query: str, *, max_results: int, ctx: Any, **_: Any) -> list[SearchHit]:
        self.calls += 1
        if self.fail:
            raise AppError(ErrorCode.provider_error, "panne", True, self.provider)
        return self.hits


def ctx() -> ProviderCallContext:
    return ProviderCallContext(run_id="run_t", node_id="source_discovery")


def service(**searchers: Any) -> SourceDiscovery:
    return SourceDiscovery(searchers=searchers, limits=LIMITS, platforms=PLATFORMS)


async def test_same_page_from_two_providers_is_one_candidate_with_both():
    exa = FakeSearch("exa", [hit("https://www.tripadvisor.fr/Hotel-golfe/?utm_source=x", "exa")])
    tav = FakeSearch("tavily", [hit("https://tripadvisor.fr/Hotel-golfe", "tavily")])
    svc = service(exa=exa, tavily=tav)
    outcome = await svc.search(INTAKE, OFFICIAL, ctx())
    assert outcome.queries_run == 4 and exa.calls == 2 and tav.calls == 2
    assert len(outcome.merged) == 1
    assert set(outcome.merged[0].providers) == {"exa", "tavily"}
    assert outcome.contribution["exa"]["unique"] == 0


async def test_firecrawl_search_is_fallback_only_when_a_provider_fails_entirely():
    fc = FakeSearch("firecrawl_search", [hit("https://annuaire.fr/golfe", "firecrawl_search")])
    ok = service(exa=FakeSearch("exa"), tavily=FakeSearch("tavily"), firecrawl_search=fc)
    await ok.search(INTAKE, OFFICIAL, ctx())
    assert fc.calls == 0
    ko = service(exa=FakeSearch("exa", fail=True), tavily=FakeSearch("tavily"), firecrawl_search=fc)
    outcome = await ko.search(INTAKE, OFFICIAL, ctx())
    assert fc.calls == 2 and len(outcome.errors) == 2
    assert outcome.merged[0].providers == ["firecrawl_search"]


def test_outbound_links_and_candidates_keep_evidence_and_skip_official_domain():
    svc = service()
    links = [
        "https://www.facebook.com/hotelgolfe",
        "https://facebook.com/hotelgolfe/",
        "https://www.hotel-golfe.fr/contact",
        "https://example.org/partenaire",
    ]
    outbound = svc.outbound(OFFICIAL, links)
    assert outbound == [("https://www.facebook.com/hotelgolfe", "social_profile")]
    from app.services.search_fusion import SearchFusion

    merged = SearchFusion().merge(
        [hit("https://facebook.com/hotelgolfe", "exa"), hit("https://hotel-golfe.fr/chambres", "tavily")]
    )
    cands = svc.candidates(OFFICIAL, merged, outbound, max_candidates=10)
    assert len(cands) == 1  # page officielle écartée, doublon fusionné avec le lien sortant
    assert cands[0].discovery_method == "link_from_official_site" and cands[0].providers == ["exa"]
    assert cands[0].evidence


def _verdict(cid: str, **kw: Any) -> dict[str, Any]:
    base = {
        "candidate_id": cid,
        "decision": "keep",
        "source_type": "social_profile",
        "officiality": "third_party",
        "officiality_evidence": None,
        "relevance": 0.8,
        "relevance_reason": "pertinent",
        "entity_match_confidence": 0.8,
        "crawl_priority": 2,
    }
    return {**base, **kw}


def _registry(verdicts: list[dict[str, Any]], homonyms: list[dict[str, Any]] | None = None):
    svc = service()
    from app.services.search_fusion import SearchFusion

    merged = SearchFusion().merge(
        [
            hit("https://instagram.com/hotelgolfe", "exa"),
            hit("https://www.hotel-golfe-biarritz.fr/", "tavily", title="Hôtel du Golfe Biarritz"),
        ]
    )
    outbound = [("https://www.facebook.com/hotelgolfe", "social_profile")]
    cands = svc.candidates(OFFICIAL, merged, outbound, max_candidates=10)
    qualification = {
        "entity": {
            "primary_name": "Hôtel du Golfe",
            "aliases": [],
            "status": "probable",
            "organization_type": "business",
            "homonyms": homonyms or [],
        },
        "candidates": verdicts,
        "next_suggested_queries": ["hotel golfe ajaccio presse"],
    }
    od = [
        {
            "source_id": "src_od",
            "source_type": "open_data",
            "status": "crawled",
            "relevance": 0.8,
            "notes": [],
        }
    ]
    return build_registry(
        "prj_t",
        INTAKE,
        candidates=cands,
        qualification=qualification,
        open_data_sources=od,
        queries_run=4,
        min_relevance=0.4,
        max_sources=12,
    )


def test_officiality_requires_proof():
    registry, _ = _registry(
        [
            _verdict("c1", officiality="confirmed_official"),  # lien depuis le site : likely au mieux
            _verdict("c2", officiality="likely_official", source_type="open_data"),  # aucune preuve
            _verdict("c3", decision="reject", relevance=0.1, relevance_reason="homonyme"),
        ]
    )
    by_url = {s.get("url"): s for s in registry["sources"]}
    assert registry["sources"][0]["officiality"] == "confirmed_official"
    assert by_url["https://www.facebook.com/hotelgolfe"]["officiality"] == "likely_official"
    assert by_url["https://www.facebook.com/hotelgolfe"]["officiality_evidence"]
    assert by_url["https://instagram.com/hotelgolfe"]["officiality"] == "unknown"
    assert by_url["https://instagram.com/hotelgolfe"]["source_type"] == "other"  # open_data sans API


def test_homonym_rejected_and_kept_with_reason():
    registry, _ = _registry(
        [
            _verdict("c1"),
            _verdict("c2"),
            _verdict("c3", decision="reject", relevance=0.1, relevance_reason="Homonyme à Biarritz"),
        ],
        homonyms=[{"label": "Hôtel du Golfe (Biarritz)", "candidate_id": "c3", "reason": "autre ville"}],
    )
    rejected = [s for s in registry["sources"] if s["status"] == "rejected"]
    assert len(rejected) == 1 and rejected[0]["relevance_reason"] == "Homonyme à Biarritz"
    assert registry["entity_resolution"]["homonyms"][0]["url"] == "https://www.hotel-golfe-biarritz.fr/"


def test_coverage_counts_are_consistent():
    registry, _ = _registry(
        [_verdict("c1"), _verdict("c2", relevance=0.2), _verdict("c3", decision="reject")]
    )
    cov = registry["coverage"]
    assert cov["discovered"] == len(registry["sources"]) == 5
    assert cov["qualified"] + cov["rejected"] == cov["discovered"]
    assert cov["crawled"] == 1 and cov["queries_run"] == 4
    assert "open_data" not in cov["source_types_missing"]
    assert "press" in cov["source_types_missing"]
    fb = registry["sources"][1]["source_id"]
    updated = with_crawl_statuses(registry, {fb: "blocked"})
    assert updated["coverage"]["blocked"] == 1 and updated["coverage"]["crawled"] == 1
    assert updated["coverage"]["qualified"] == cov["qualified"]


def test_unknown_candidate_id_is_a_semantic_error():
    errors = check_qualification({"candidates": [_verdict("c99")]}, {"c1"})
    assert errors and "c99" in errors[0]


@pytest.mark.parametrize("cap", [2])
def test_max_sources_cap_rejects_least_relevant(cap):
    svc = service()
    outbound = [(f"https://facebook.com/p{i}", "social_profile") for i in range(3)]
    cands = svc.candidates(OFFICIAL, [], outbound, max_candidates=10)
    registry, warnings = build_registry(
        "prj_t",
        INTAKE,
        candidates=cands,
        qualification=None,
        open_data_sources=[],
        queries_run=0,
        min_relevance=0.4,
        max_sources=cap,
    )
    assert sum(s["status"] == "qualified" for s in registry["sources"]) == cap
    assert warnings and registry["sources"][0]["status"] == "qualified"


async def test_no_url_search_by_name_and_official_site_promoted_by_rule():
    intake = {**INTAKE, "urls": []}
    exa = FakeSearch(
        "exa",
        [
            hit("https://www.hotel-du-golfe.fr/", "exa"),
            hit("https://golfe-immo.fr/", "exa"),
            hit("https://www.hotel-du-golfe.fr/actualites", "exa"),
        ],
    )
    svc = service(exa=exa, tavily=FakeSearch("tavily"))
    outcome = await svc.search(intake, "", ctx())
    assert exa.calls == 2  # pas de requête « similaire à » sans URL
    cands = svc.candidates("", outcome.merged, [], max_candidates=10)
    verdicts = [
        _verdict(c.candidate_id, source_type="official_website", officiality="confirmed_official")
        for c in cands
    ]
    registry, warnings = build_registry(
        "prj_t",
        intake,
        candidates=cands,
        qualification={"entity": {}, "candidates": verdicts, "next_suggested_queries": []},
        open_data_sources=[],
        queries_run=outcome.queries_run,
        min_relevance=0.4,
        max_sources=12,
    )
    by_domain = {s["domain"]: s for s in registry["sources"]}
    official = next(
        s for s in registry["sources"] if s["url"] == "https://www.hotel-du-golfe.fr/"
    )  # domaine = nom de l'entité : promu, mais jamais « confirmé »
    assert official["source_type"] == "official_website" and official["officiality"] == "likely_official"
    assert by_domain["golfe-immo.fr"]["source_type"] != "official_website"
    page = next(s for s in registry["sources"] if s["url"].endswith("/actualites"))
    assert page["status"] == "rejected" and "couverte par le crawl" in page["relevance_reason"]
    assert not warnings
    assert validate("source-registry", registry) == []


def test_no_url_and_no_matching_domain_warns_without_official():
    registry, warnings = build_registry(
        "prj_t",
        {**INTAKE, "urls": []},
        candidates=[],
        qualification=None,
        open_data_sources=[],
        queries_run=0,
        min_relevance=0.4,
        max_sources=12,
    )
    assert registry["sources"] == [] and "Aucun site officiel" in warnings[0]


async def test_excluded_platforms_are_filtered_everywhere():
    exa = FakeSearch(
        "exa", [hit("https://www.youtube.com/watch?v=1", "exa"), hit("https://annuaire.fr/g", "exa")]
    )
    svc = SourceDiscovery(
        searchers={"exa": exa}, limits=LIMITS, platforms=PLATFORMS, excluded=["youtube.com", "facebook.com"]
    )
    outcome = await svc.search(INTAKE, OFFICIAL, ctx())
    assert [m.url for m in outcome.merged] == ["https://annuaire.fr/g"]
    assert outcome.log[0]["excluded"] == 1
    assert svc.outbound(OFFICIAL, ["https://m.facebook.com/golfe", "https://instagram.com/golfe"]) == [
        ("https://instagram.com/golfe", "social_profile")
    ]


def test_accented_search_urls_are_encoded_and_registry_stays_valid():
    from app.services.discovery import to_uri
    from app.services.search_fusion import SearchFusion

    url = "https://www.linkedin.com/company/boulangerie-pâtisserie-casanova-1887"
    assert to_uri(url) == "https://www.linkedin.com/company/boulangerie-p%C3%A2tisserie-casanova-1887"
    assert to_uri("https://exemple.fr/a%20b?q=1") == "https://exemple.fr/a%20b?q=1"  # déjà encodé : inchangé
    svc = service()
    cands = svc.candidates(OFFICIAL, SearchFusion().merge([hit(url, "exa")]), [], max_candidates=5)
    registry, _ = build_registry(
        "prj_01TESTDISCOVERY0000000000",
        INTAKE,
        candidates=cands,
        qualification=None,
        open_data_sources=[],
        queries_run=1,
        min_relevance=0.4,
        max_sources=12,
    )
    assert validate("source-registry", registry) == []
