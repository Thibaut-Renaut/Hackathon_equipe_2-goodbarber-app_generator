from __future__ import annotations

import pytest
from provider_helpers import make_ctx

from app.core.errors import AppError, ErrorCode
from app.core.policy import PolicyGuard
from app.core.security import UrlSafety


def fake_resolver(table):
    return lambda host: table[host]


SAFETY = UrlSafety(
    fake_resolver(
        {
            "public.example": ["93.184.216.34"],
            "evil.example": ["93.184.216.34", "10.0.0.5"],  # une seule adresse privée suffit à refuser
            "internal.example": ["192.168.1.10"],
        }
    )
)


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/admin",
        "http://10.1.2.3/",
        "http://169.254.169.254/latest/meta-data/",
        "http://[::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://0.0.0.0/",
        "file:///etc/passwd",
        "ftp://public.example/",
        "http://internal.example/",
        "http://evil.example/",
        "http:///sans-hote",
    ],
)
def test_url_safety_blocks(url):
    with pytest.raises(AppError) as err:
        SAFETY.check(url)
    assert err.value.code == ErrorCode.ssrf_blocked


def test_url_safety_allows_public_and_normalizes():
    assert SAFETY.check("HTTPS://Public.Example#section") == "https://public.example/"


def test_policy_allows_listed_tool_and_counts_calls():
    guard = PolicyGuard()
    ctx = make_ctx("source_discovery")
    guard.authorize(ctx, "exa_search")
    guard.authorize(ctx, "tavily_search")
    assert guard.calls("run_test", "source_discovery") == 2


def test_policy_denies_tool_not_listed():
    with pytest.raises(AppError) as err:
        PolicyGuard().authorize(make_ctx("business_dna"), "firecrawl_scrape")
    assert err.value.code == ErrorCode.policy_denied


def test_policy_denies_unknown_node():
    with pytest.raises(AppError):
        PolicyGuard().authorize(make_ctx("nope"), "exa_search")


def test_policy_registry_domains():
    guard = PolicyGuard()
    ctx = make_ctx("crawl", registry=("hotel-fictif-golfe.fr",))
    guard.authorize(ctx, "firecrawl_scrape", "https://www.hotel-fictif-golfe.fr/chambres")
    with pytest.raises(AppError):
        guard.authorize(ctx, "firecrawl_scrape", "https://autre-site.example/")


def test_policy_max_calls():
    policies = {
        "policies": [
            {"node_id": "n", "allowed_tools": ["exa_search"], "allowed_domains": ["*"], "max_calls": 2}
        ]
    }
    guard, ctx = PolicyGuard(policies), make_ctx("n")
    guard.authorize(ctx, "exa_search")
    guard.authorize(ctx, "exa_search")
    with pytest.raises(AppError) as err:
        guard.authorize(ctx, "exa_search")
    assert "max_calls" in err.value.message
