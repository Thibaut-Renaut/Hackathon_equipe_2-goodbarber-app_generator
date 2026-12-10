"""P05 — CrawlPlanner : ordre de priorité, pénalités, doublons de langue, dédoublonnage d'URL."""

from __future__ import annotations

from app.services.crawl_plan import CrawlPlanner

HOME = "https://www.exemple.fr/"


def plan(urls: list[str], limit: int = 20):
    return CrawlPlanner().plan(HOME, [{"url": u, "title": None} for u in urls], limit)


def test_priority_order_home_offers_contact_about_news_faq():
    kept, _ = plan(
        [
            HOME + "faq",
            HOME + "actualites",
            HOME + "a-propos",
            HOME + "contact",
            HOME + "nos-offres",
            HOME + "divers",
        ]
    )
    assert [p.url.removeprefix(HOME.rstrip("/")) for p in kept] == [
        "/",
        "/nos-offres",
        "/contact",
        "/a-propos",
        "/actualites",
        "/faq",
        "/divers",
    ]


def test_penalties_language_duplicates_and_exclusions():
    kept, skipped = plan(
        [
            HOME + "mentions-legales",
            HOME + "blog?page=3",
            HOME + "en/contact",
            HOME + "plaquette.pdf",
            "https://autre-site.fr/x",
            HOME + "services",
        ]
    )
    urls = [p.url for p in kept]
    assert urls[:2] == [HOME, HOME + "services"]
    assert kept[-1].score == 0.05 and "pénalisée" in kept[-1].reason
    reasons = {s["url"]: s["reason"] for s in skipped}
    assert "doublon de langue" in reasons[HOME + "en/contact"]
    assert "non HTML" in reasons[HOME + "plaquette.pdf"]
    assert "hors du domaine" in reasons["https://autre-site.fr/x"]


def test_url_dedup_slash_www_utm():
    kept, _ = plan(
        [
            "https://exemple.fr/contact/",
            HOME + "contact?utm_source=news",
            HOME + "contact",
            "https://exemple.fr/",
        ]
    )
    assert len(kept) == 2


def test_limit_reports_unvisited_with_reason():
    kept, skipped = plan([HOME + f"page-{i}" for i in range(5)], limit=3)
    assert len(kept) == 3
    assert sum("au-delà de la limite" in s["reason"] for s in skipped) == 3
