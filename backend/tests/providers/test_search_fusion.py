from app.providers.base import SearchHit
from app.services.search_fusion import SearchFusion, normalize_url


def hit(url, provider, rank=1, query="q", title=None, snippet=None):
    return SearchHit(
        url=url, title=title, snippet=snippet, score=None, provider=provider, query=query, rank=rank
    )


def test_normalize_url_ignores_www_tracking_fragment_slash_scheme():
    a = normalize_url("http://www.Hotel-Fictif-Golfe.fr/chambres/?utm_source=exa&b=2&a=1#top")
    b = normalize_url("https://hotel-fictif-golfe.fr/chambres?a=1&b=2&fbclid=xyz")
    assert a == b == "https://hotel-fictif-golfe.fr/chambres?a=1&b=2"


def test_same_page_from_exa_and_tavily_is_one_hit_with_two_providers():
    merged = SearchFusion().merge(
        [
            hit(
                "https://www.hotel-fictif-golfe.fr/?utm_source=exa",
                "exa",
                rank=1,
                query="q-exa",
                title="Hôtel",
            ),
            hit(
                "https://hotel-fictif-golfe.fr",
                "tavily",
                rank=2,
                query="q-tavily",
                snippet="Hôtel familial à Porticcio",
            ),
            hit("https://annuaire.example/x", "exa", rank=2),
        ]
    )
    assert len(merged) == 2
    top = merged[0]
    assert top.providers == ["exa", "tavily"] and top.queries == ["q-exa", "q-tavily"]
    assert (
        top.best_title == "Hôtel" and top.best_snippet == "Hôtel familial à Porticcio" and top.best_rank == 1
    )
    assert len(top.alternate_urls) == 2


def test_provider_contribution_counts_unique_finds():
    merged = SearchFusion().merge(
        [
            hit("https://a.example", "exa"),
            hit("https://a.example", "tavily"),
            hit("https://b.example", "exa"),
            hit("https://c.example", "tavily"),
            hit("https://d.example", "tavily"),
        ]
    )
    assert SearchFusion.provider_contribution(merged) == {
        "exa": {"found": 2, "unique": 1},
        "tavily": {"found": 3, "unique": 2},
    }
