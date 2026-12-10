"""P08 — gap filler : lacunes critiques, pages candidates sûres, une passe bornée, trace complète."""

from __future__ import annotations

import copy
from typing import Any

import pytest

from app.core.config import get_settings
from app.core.costs import CostTracker
from app.graph.policies import call_context
from app.services.gap_filler import GapFiller, detect_gaps
from app.storage.files import ProjectPaths
from tests.intelligence.helpers import FakeCrawler, FakeSearcher, fact, registry, source

CFG = get_settings().config["gap_filler"]
REG = registry(
    source("src_off", "https://exemple.fr/", "exemple.fr"),
    source("src_dir", "https://annuaire.fr/hotel", "annuaire.fr", source_type="directory"),
)
BASE_FACTS = [fact("fact_name", "identity", "Hôtel"), fact("fact_offer", "offerings", "chambres")]
LOGO = [{"asset_type": "logo"}]


def filler(
    tmp_path, *, searchers=None, pages=None, max_calls=6, limits=None
) -> tuple[GapFiller, FakeCrawler]:
    crawler = FakeCrawler(pages or {})
    return (
        GapFiller(
            cfg=CFG,
            limits=limits or {"enabled": True, "max_passes": 1, "max_queries": 3},
            max_calls=max_calls,
            searchers=searchers or {},
            crawler=crawler,
            paths=ProjectPaths("prj_TEST", tmp_path).ensure(),
        ),
        crawler,
    )


def extractor(families: dict[str, str]):  # noqa: ANN201
    """Faux extracteur : un fait de la famille associée à un mot du texte de la page."""
    calls: list[str] = []

    async def extract(document: dict[str, Any], text: str) -> tuple[list[dict[str, Any]], int]:
        calls.append(document["url"])
        found = [
            fact(f"fact_{family}_{len(calls)}", family, text, doc=document["document_id"])
            for word, family in families.items()
            if word in text
        ]
        return found, 0

    extract.calls = calls  # type: ignore[attr-defined]
    return extract


async def run(f: GapFiller, extract, facts=None, assets=None, skipped=None) -> Any:  # noqa: ANN001
    return await f.run(
        project_id="prj_TEST",
        entity_name="Hôtel Les Jardins",
        location="Porticcio",
        registry=copy.deepcopy(REG),
        facts=facts if facts is not None else BASE_FACTS,
        assets=assets if assets is not None else LOGO,
        crawled_urls=["https://exemple.fr/"],
        skipped_urls=skipped or [],
        extract=extract,
        ctx=call_context("gap_filler", "run_TEST", CostTracker(), frozenset({"exemple.fr"})),
    )


def test_detect_gaps():
    gaps = detect_gaps(CFG, BASE_FACTS + [fact("fact_x", "contact", "tel", status="rejected")], [])
    assert [g.key for g in gaps] == ["contact", "opening_hours", "logo"]
    assert (
        detect_gaps(CFG, BASE_FACTS + [fact("c", "locations", "x"), fact("h", "opening_hours", "x")], LOGO)
        == []
    )


async def test_unvisited_official_page_is_used_before_any_search(tmp_path):
    searcher = FakeSearcher("tavily", ["https://exemple.fr/autre"])
    f, crawler = filler(
        tmp_path,
        searchers={"tavily": searcher},
        pages={"https://exemple.fr/contact": "Téléphone 04 95 00 00 00, ouvert de 9h à 18h"},
    )
    extract = extractor({"Téléphone": "contact", "ouvert": "opening_hours"})
    skipped = [
        {"url": "https://exemple.fr/mentions-legales", "reason": "limite"},
        {"url": "https://exemple.fr/contact", "reason": "limite"},
    ]
    result = await run(f, extract, skipped=skipped)
    assert crawler.scraped == ["https://exemple.fr/contact"]
    # la page contact comble aussi les horaires : la lacune horaires n'est plus cherchée ensuite
    assert [g.key for g in result.resolved] == ["contact", "opening_hours"]
    assert result.remaining == []
    assert len(result.documents) == 1 and len(result.facts) == 2
    assert result.documents[0]["source_id"] == "src_off"


async def test_search_keeps_only_registry_domains_and_remaining_gaps_stay_explicit(tmp_path):
    searcher = FakeSearcher(
        "tavily", ["https://inconnu.com/hotel", "https://exemple.fr/", "https://annuaire.fr/hotel-horaires"]
    )
    f, crawler = filler(
        tmp_path,
        searchers={"tavily": searcher},
        pages={"https://annuaire.fr/hotel-horaires": "ouvert tous les jours"},
    )
    result = await run(
        f, extractor({"ouvert": "opening_hours"}), facts=BASE_FACTS + [fact("c", "contact", "x")]
    )
    assert crawler.scraped == ["https://annuaire.fr/hotel-horaires"]
    assert result.documents[0]["source_id"] == "src_dir"
    query = result.trace["passes"][0]["queries"][0]
    assert query["kept"] == "https://annuaire.fr/hotel-horaires"
    assert {s["reason"] for s in query["skipped"]} == {"domaine hors Source Registry", "page déjà collectée"}
    assert "Porticcio" in searcher.queries[0]
    assert [g.key for g in result.remaining] == []


async def test_bounded_single_pass_and_call_budget(tmp_path):
    searcher = FakeSearcher("tavily", [])  # rien trouvé
    f, crawler = filler(tmp_path, searchers={"tavily": searcher}, max_calls=4)
    facts = [fact("fact_name", "identity", "Hôtel")]  # contact, offre, horaires et logo manquent
    result = await run(f, extractor({}), facts=facts, assets=[])
    assert len(result.trace["passes"]) == 1  # une seule passe même si des lacunes restent
    # 4 appels max : une requête n'est lancée que si elle et une page tiennent (1 + 2) ⇒ 2 requêtes
    assert len(searcher.queries) == 2 and result.trace["queries_run"] == 2
    assert crawler.scraped == []
    assert [g.key for g in result.remaining] == ["contact", "offer", "opening_hours", "logo"]
    dna_gap = result.remaining[-1].as_dna_gap("ask_user")
    assert dna_gap["module"] == "identity" and "logo" in dna_gap["description"]


async def test_max_queries_from_profile(tmp_path):
    searcher = FakeSearcher("tavily", [])
    f, _ = filler(
        tmp_path,
        searchers={"tavily": searcher},
        max_calls=50,
        limits={"enabled": True, "max_passes": 3, "max_queries": 1},
    )
    result = await run(f, extractor({}), facts=[fact("fact_name", "identity", "Hôtel")], assets=[])
    assert len(searcher.queries) == 1
    assert len(result.trace["passes"]) == 1  # aucune page planifiée : pas de passe inutile


async def test_no_gap_no_call(tmp_path):
    searcher = FakeSearcher("tavily", ["https://exemple.fr/x"])
    f, crawler = filler(tmp_path, searchers={"tavily": searcher})
    facts = BASE_FACTS + [fact("c", "contact", "x"), fact("h", "opening_hours", "x")]
    result = await run(f, extractor({}), facts=facts)
    assert result.initial == [] and searcher.queries == [] and crawler.scraped == []


@pytest.mark.parametrize("failing", [True])
async def test_failed_page_is_traced(tmp_path, failing):
    searcher = FakeSearcher("tavily", ["https://exemple.fr/horaires"])
    f, _ = filler(tmp_path, searchers={"tavily": searcher})  # la page renvoie 404
    result = await run(f, extractor({}), facts=BASE_FACTS + [fact("c", "contact", "x")])
    page = result.trace["passes"][0]["pages"][0]
    assert failing and page["status"] == "failed" and result.errors
    assert [g.key for g in result.remaining] == ["opening_hours"]


async def test_provider_is_chosen_per_gap(tmp_path):
    tavily, exa = FakeSearcher("tavily", []), FakeSearcher("exa", [])
    f, _ = filler(tmp_path, searchers={"tavily": tavily, "exa": exa}, max_calls=50)
    facts = [fact("fact_name", "identity", "Hôtel")]  # contact, offre, horaires manquent
    await run(f, extractor({}), facts=facts)
    # ordre de config/gap_filler.json : contact et horaires → tavily d'abord, offre → exa d'abord
    assert len(tavily.queries) == 2 and len(exa.queries) == 1
    assert CFG["critical_gaps"]["contact"]["providers"][0] == "tavily"
    assert CFG["critical_gaps"]["offer"]["providers"][0] == "exa"
    assert CFG["critical_gaps"]["logo"]["providers"] == []  # le logo ne se cherche pas par requête


class FakeDataFair:
    def __init__(self, datasets: list[dict[str, Any]], rows: dict[str, list[dict[str, Any]]]) -> None:
        self.datasets, self.rows = datasets, rows
        self.searches: list[str] = []

    async def search_datasets(self, base_url, q, size, ctx):  # noqa: ANN001, ANN201
        assert ctx.node_id == "gap_filler"
        self.searches.append(q)
        return self.datasets

    async def lines(self, base_url, dataset_id, *, q=None, size=20, after=None, ctx=None):  # noqa: ANN001, ANN201
        rows = self.rows.get(dataset_id, [])
        return {"total": len(rows), "results": rows, "next": None}


async def test_open_data_fills_a_gap_when_web_search_finds_nothing(tmp_path):
    from app.services.opendata import OpenDataService

    client = FakeDataFair(
        [
            {"id": "deja", "title": "Hébergements", "license": None},
            {"id": "horaires", "title": "Horaires des commerces", "license": None},
        ],
        {
            "deja": [{"nom": "Hôtel Les Jardins", "horaires": "9h-18h"}],
            "horaires": [{"nom": "Hôtel Les Jardins", "horaires": "ouvert 9h-18h"}],
        },
    )
    config = {**get_settings().config["open_data"], "known_datasets": []}
    f, _ = filler(tmp_path, searchers={"tavily": FakeSearcher("tavily", [])}, max_calls=50)
    f.open_data = OpenDataService(client, config, max_datasets=1)
    reg = copy.deepcopy(REG)
    reg["sources"].append(
        {
            **source("src_od", "https://x/datasets/deja/lines", "x"),
            "source_type": "open_data",
            "open_data": {"dataset_id": "deja"},
        }
    )
    facts = BASE_FACTS + [fact("c", "contact", "x")]
    result = await f.run(
        project_id="prj_TEST",
        entity_name="Hôtel Les Jardins",
        location="Porticcio",
        registry=reg,
        facts=facts,
        assets=LOGO,
        crawled_urls=[],
        skipped_urls=[],
        extract=extractor({"ouvert": "opening_hours"}),
        ctx=call_context("gap_filler", "run_TEST", CostTracker(), frozenset()),
    )
    assert client.searches == ["horaires Porticcio"]  # requête propre à la lacune
    assert [g.key for g in result.resolved] == ["opening_hours"]
    assert [s["open_data"]["dataset_id"] for s in result.new_sources] == ["horaires"]
    assert result.new_sources[0]["status"] == "crawled" and len(result.open_data_rows) == 1
    od = result.trace["passes"][0]["queries"][-1]
    assert od["provider"] == "open_data" and od["kept"].endswith("/horaires/lines")


async def test_remaining_gap_carries_its_question(tmp_path):
    f, _ = filler(tmp_path, max_calls=0)
    result = await run(f, extractor({}), facts=BASE_FACTS + [fact("c", "contact", "x")])
    assert [g.key for g in result.remaining] == ["opening_hours"]
    assert result.remaining[0].question == CFG["critical_gaps"]["opening_hours"]["question"]
