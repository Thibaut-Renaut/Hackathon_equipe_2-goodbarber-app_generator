"""Exa, Tavily, Firecrawl, Data Fair : requêtes émises, parsing, erreurs, retries. Aucune clé réelle."""

from __future__ import annotations

import json

import httpx
import pytest
import respx
from provider_helpers import FAKE_KEYS, fixture_json, make_ctx

from app.core.errors import AppError, ErrorCode
from app.providers.exa import ExaProvider
from app.providers.firecrawl import FirecrawlProvider
from app.providers.opendata import DataFairClient
from app.providers.tavily import TavilyProvider

EXA = "https://api.exa.ai/search"
TAVILY = "https://api.tavily.com/search"
FC = "https://api.firecrawl.dev/v2"
DF = "https://data.corsica/data-fair/api/v1"


@respx.mock
async def test_exa_search_request_and_parsing(settings, client, guard):
    route = respx.post(EXA).respond(json=fixture_json("exa_search.json"))
    hits = await ExaProvider(client=client, guard=guard, settings=settings).search(
        "hôtel Porticcio", max_results=5, ctx=make_ctx(), category="company"
    )
    request = route.calls.last.request
    body = json.loads(request.content)
    assert request.headers["x-api-key"] == FAKE_KEYS["exa_api_key"]
    assert body["numResults"] == 5 and body["category"] == "company" and body["type"] == "auto"
    assert [h.rank for h in hits] == [1, 2]
    assert hits[0].provider == "exa" and hits[0].score is None  # pas de score en mode auto
    assert "3 étoiles" in hits[0].snippet
    assert hits[1].published_at.startswith("2026-05-02")


@respx.mock
async def test_exa_search_related_excludes_official_domain(settings, client, guard):
    route = respx.post(EXA).respond(json=fixture_json("exa_search.json"))
    await ExaProvider(client=client, guard=guard, settings=settings).search_related(
        "https://www.hotel-fictif-golfe.fr/", "Hôtel 3 étoiles à Porticcio", max_results=5, ctx=make_ctx()
    )
    assert json.loads(route.calls.last.request.content)["excludeDomains"] == ["hotel-fictif-golfe.fr"]


async def test_exa_unknown_category_rejected(settings, client, guard):
    with pytest.raises(AppError):
        await ExaProvider(client=client, guard=guard, settings=settings).search(
            "x", max_results=1, ctx=make_ctx(), category="tweet"
        )


async def test_missing_key_is_auth_error(settings_without_keys, client, guard):
    with pytest.raises(AppError) as err:
        await TavilyProvider(client=client, guard=guard, settings=settings_without_keys).search(
            "x", max_results=1, ctx=make_ctx()
        )
    assert err.value.code == ErrorCode.auth_error and "TAVILY_API_KEY" in err.value.message


@respx.mock
async def test_tavily_search_bearer_and_parsing(settings, client, guard):
    route = respx.post(TAVILY).respond(json=fixture_json("tavily_search.json"))
    hits = await TavilyProvider(client=client, guard=guard, settings=settings).search(
        "Hôtel Les Jardins du Golfe Porticcio", max_results=50, ctx=make_ctx()
    )
    request = route.calls.last.request
    assert request.headers["authorization"] == f"Bearer {FAKE_KEYS['tavily_api_key']}"
    assert json.loads(request.content)["max_results"] == 20  # plafonné (doc : 0-20)
    assert hits[0].score == 0.91 and hits[1].published_at == "2026-07-14"


@respx.mock
async def test_firecrawl_map_scrape_search(settings, client, guard):
    respx.post(f"{FC}/map").respond(json=fixture_json("firecrawl_map.json"))
    respx.post(f"{FC}/scrape").respond(json=fixture_json("firecrawl_scrape.json"))
    respx.post(f"{FC}/search").respond(json=fixture_json("firecrawl_search.json"))
    fc = FirecrawlProvider(client=client, guard=guard, settings=settings)
    crawl_ctx = make_ctx("crawl", registry=("hotel-fictif-golfe.fr",))

    links = await fc.map_links("https://www.hotel-fictif-golfe.fr/", limit=50, ctx=crawl_ctx)
    assert links[1] == {
        "url": "https://www.hotel-fictif-golfe.fr/chambres",
        "title": "Nos chambres",
        "description": None,
    }
    assert len(await fc.map("https://www.hotel-fictif-golfe.fr/", limit=50, ctx=crawl_ctx)) == 3

    page = await fc.scrape("https://hotel-fictif-golfe.fr", ctx=crawl_ctx)
    assert page.final_url == "https://www.hotel-fictif-golfe.fr/" and page.status_code == 200
    assert "3 étoiles" in page.markdown and "tel:+33495000000" in page.links

    hits = await fc.search("Jardins du Golfe", max_results=5, ctx=make_ctx())
    assert [h.provider for h in hits] == ["firecrawl_search"] * 2 and hits[0].score is None


@respx.mock
async def test_firecrawl_scrape_blocked_site(settings, client, guard):
    payload = fixture_json("firecrawl_scrape.json")
    payload["data"]["metadata"].update(statusCode=403, error="Forbidden")
    respx.post(f"{FC}/scrape").respond(json=payload)
    with pytest.raises(AppError) as err:
        await FirecrawlProvider(client=client, guard=guard, settings=settings).scrape(
            "https://hotel-fictif-golfe.fr", ctx=make_ctx("crawl", registry=("hotel-fictif-golfe.fr",))
        )
    assert err.value.code == ErrorCode.blocked_by_site


async def test_firecrawl_scrape_outside_registry_denied(settings, client, guard):
    with pytest.raises(AppError) as err:
        await FirecrawlProvider(client=client, guard=guard, settings=settings).scrape(
            "https://autre.example/", ctx=make_ctx("crawl", registry=("hotel-fictif-golfe.fr",))
        )
    assert err.value.code == ErrorCode.policy_denied


@respx.mock
async def test_retry_on_transient_then_success(settings, client, guard):
    route = respx.post(TAVILY).mock(
        side_effect=[
            httpx.Response(503),
            httpx.Response(429, headers={"retry-after": "1"}),
            httpx.Response(200, json=fixture_json("tavily_search.json")),
        ]
    )
    hits = await TavilyProvider(client=client, guard=guard, settings=settings).search(
        "x", max_results=2, ctx=make_ctx()
    )
    assert route.call_count == 3 and len(hits) == 2


@respx.mock
async def test_no_retry_on_auth_error_and_key_not_leaked(settings, client, guard):
    route = respx.post(EXA).respond(401, json={"error": "invalid key", "tag": "AUTH"})
    with pytest.raises(AppError) as err:
        await ExaProvider(client=client, guard=guard, settings=settings).search(
            "x", max_results=1, ctx=make_ctx()
        )
    assert route.call_count == 1
    assert err.value.code == ErrorCode.auth_error
    assert FAKE_KEYS["exa_api_key"] not in str(err.value)


@respx.mock
async def test_timeout_retried_then_normalized(settings, client, guard):
    route = respx.post(TAVILY).mock(side_effect=httpx.ReadTimeout("lent"))
    with pytest.raises(AppError) as err:
        await TavilyProvider(client=client, guard=guard, settings=settings).search(
            "x", max_results=1, ctx=make_ctx()
        )
    assert route.call_count == 3  # 1 + 2 retries
    assert err.value.code == ErrorCode.timeout and err.value.retryable


@respx.mock
async def test_quota_exceeded_402(settings, client, guard):
    respx.post(EXA).respond(402, json={"error": "no credits"})
    with pytest.raises(AppError) as err:
        await ExaProvider(client=client, guard=guard, settings=settings).search(
            "x", max_results=1, ctx=make_ctx()
        )
    assert err.value.code == ErrorCode.quota_exceeded


@respx.mock
async def test_datafair_datasets_and_lines(settings, client, guard):
    respx.get(f"{DF}/datasets").respond(json=fixture_json("datafair_datasets.json"))
    lines_route = respx.get(f"{DF}/datasets/ghtwns803tm5tleerlhqnwdx/lines").respond(
        json=fixture_json("datafair_lines.json")
    )
    df = DataFairClient(client=client, guard=guard, settings=settings)
    datasets = await df.search_datasets(DF, "hébergements classés", 5, make_ctx())
    assert datasets[0]["id"] == "ghtwns803tm5tleerlhqnwdx"
    ctx_crawl = make_ctx("crawl", registry=("data.corsica",))
    page = await df.lines(DF, "ghtwns803tm5tleerlhqnwdx", q="JARDINS DU GOLFE", size=1, ctx=ctx_crawl)
    assert page["total"] == 1 and "after=1" in page["next"]
    assert lines_route.calls.last.request.url.params["q"] == "JARDINS DU GOLFE"
