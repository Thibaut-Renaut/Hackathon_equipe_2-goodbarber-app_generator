"""P05 — graphe complet avec recherche, qualification, open data et sources tierces (fournisseurs simulés)."""

from __future__ import annotations

import re
from typing import Any

from app.providers.base import SearchHit
from tests.opendata.test_opendata import LICENSE, FakeDataFair


class Searcher:
    def __init__(self, provider: str, urls: list[str]) -> None:
        self.provider, self.urls = provider, urls

    async def search(self, query: str, *, max_results: int, ctx: Any, **_: Any) -> list[SearchHit]:
        ctx_tool = {"exa": "exa_search", "tavily": "tavily_search"}[self.provider]
        # P08 : le gap filler fait aussi des requêtes ciblées (outils autorisés par sa policy)
        assert ctx.node_id in ("source_discovery", "gap_filler"), ctx_tool
        return [
            SearchHit(
                url=u,
                title=f"Hôtel {i}",
                snippet="extrait",
                score=None,
                provider=self.provider,
                query=query,
                rank=i + 1,
            )
            for i, u in enumerate(self.urls)
        ]

    async def search_related(self, url: str, description: str, *, max_results: int, ctx: Any):
        return await self.search(description, max_results=max_results, ctx=ctx)


def qualifier(user: str) -> dict[str, Any]:
    ids = sorted(set(re.findall(r"^(c\d+) \|", user, flags=re.M)))
    candidates = []
    for cid in ids:
        homonym = "biarritz" in next(line for line in user.splitlines() if line.startswith(cid + " "))
        candidates.append(
            {
                "candidate_id": cid,
                "decision": "reject" if homonym else "keep",
                "source_type": "review_platform",
                "officiality": "confirmed_official",  # le service doit le refuser (aucune preuve)
                "officiality_evidence": None,
                "relevance": 0.1 if homonym else 0.7,
                "relevance_reason": "homonyme" if homonym else "avis sur l'établissement",
                "entity_match_confidence": 0.8,
                "crawl_priority": 3,
            }
        )
    candidates.append({**candidates[0], "candidate_id": "c42"})  # id inventé : ignoré
    return {
        "entity": {
            "primary_name": "Hôtel",
            "aliases": [],
            "status": "probable",
            "organization_type": "business",
            "homonyms": [],
        },
        "candidates": candidates,
        "next_suggested_queries": ["presse locale"],
    }


async def test_graph_discovers_third_party_and_open_data_sources(make_harness):
    h = await make_harness()
    h.deps.searchers = {
        "exa": Searcher("exa", ["https://www.tripadvisor.fr/hotel-golfe"]),
        "tavily": Searcher(
            "tavily", ["https://tripadvisor.fr/hotel-golfe/", "https://hotel-golfe-biarritz.fr/"]
        ),
    }
    h.deps.open_data = FakeDataFair(
        [{"id": "heb", "title": "Hébergements classés", "license": LICENSE}],
        {"heb": [{"nom": "HOTEL LES JARDINS DU GOLFE", "commune": "Porticcio"}]},
    )
    h.llm.overrides["source_qualifier"] = qualifier
    status = await h.runner.start(h.create())
    assert status.status == "awaiting_approval", status.error
    registry = h.deps.store.load(status.refs["source_registry"], status.project_id)
    by_type: dict[str, list[dict[str, Any]]] = {}
    for source in registry["sources"]:
        by_type.setdefault(source["source_type"], []).append(source)
    assert by_type["official_website"][0]["officiality"] == "confirmed_official"
    review = by_type["review_platform"][0]
    assert review["officiality"] == "unknown" and set(review["notes"][0].split(": ")[1].split(", ")) == {
        "exa",
        "tavily",
    }
    assert review["status"] == "failed"  # page tierce introuvable : le run continue, motif gardé
    rejected = [s for s in registry["sources"] if s["status"] == "rejected"]
    assert [s["domain"] for s in rejected] == ["hotel-golfe-biarritz.fr"]
    od = by_type["open_data"][0]
    assert od["status"] == "crawled" and od["open_data"]["license"] == LICENSE["title"]
    cov = registry["coverage"]
    assert cov["discovered"] == len(registry["sources"]) == 4
    assert cov["qualified"] + cov["rejected"] == cov["discovered"]
    assert "c42" not in str(registry)
    fact_calls = [c for c in h.llm.calls if c["role"] == "fact_extractor"]
    assert any("Hébergements classés" in c["user"] for c in fact_calls)
