"""Firecrawl v2 — map, scrape, search (Authorization: Bearer). Format vérifié le 2026-12-10.

- /v2/map  -> links = liste d'objets {url, title?, description?}
- /v2/scrape -> data.{markdown, html, links[str], metadata{sourceURL, url, statusCode, error…}}
- /v2/search -> data.web[] (pas de score : on garde le rang)
"""

from __future__ import annotations

import time
from typing import Any

from app.core.errors import AppError, ErrorCode
from app.core.http import request_json, require_key
from app.providers._common import HttpProvider
from app.providers.base import ProviderCallContext, ScrapeResult, SearchHit


class FirecrawlProvider(HttpProvider):
    name = "firecrawl"
    config_key = "firecrawl"

    def _headers(self) -> dict[str, str]:
        key = require_key(self.settings.firecrawl_api_key, "firecrawl", "FIRECRAWL_API_KEY")
        return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}

    async def _post(self, path: str, body: dict[str, Any], timeout: float | None = None) -> dict[str, Any]:
        data = await request_json(
            self.client,
            "POST",
            f"{self.cfg['base_url']}{path}",
            provider="firecrawl",
            timeout=timeout or self.cfg["timeout_seconds"],
            headers=self._headers(),
            json=body,
        )
        if not data.get("success", False):
            raise AppError(
                ErrorCode.provider_error,
                f"firecrawl {path} : {data.get('error') or 'échec'}",
                False,
                "firecrawl",
            )
        return data

    async def map(
        self, url: str, *, limit: int, ctx: ProviderCallContext, search: str | None = None
    ) -> list[str]:
        return [link["url"] for link in await self.map_links(url, limit=limit, ctx=ctx, search=search)]

    async def map_links(
        self, url: str, *, limit: int, ctx: ProviderCallContext, search: str | None = None
    ) -> list[dict[str, str | None]]:
        """Comme `map`, en gardant titre et description (utile pour prioriser les pages, P05)."""
        self._before(ctx, "firecrawl_map", url)
        body: dict[str, Any] = {"url": url, "limit": max(1, min(limit, self.cfg["map_limit_cap"]))}
        if search:
            body["search"] = search
        data = await self._post("/map", body)
        self._after(ctx, "firecrawl_map")
        return parse_map(data)

    async def scrape(self, url: str, *, ctx: ProviderCallContext) -> ScrapeResult:
        self._before(ctx, "firecrawl_scrape", url)
        started = time.perf_counter()
        body = {
            "url": url,
            "formats": self.cfg["scrape_formats"],
            "onlyMainContent": self.cfg["only_main_content"],
            "timeout": self.cfg["scrape_timeout_ms"],
        }
        data = await self._post("/scrape", body, timeout=self.cfg["scrape_timeout_ms"] / 1000 + 15)
        self._after(ctx, "firecrawl_scrape")
        return parse_scrape(data, url, int((time.perf_counter() - started) * 1000))

    async def branding(self, url: str, *, ctx: ProviderCallContext) -> dict[str, Any]:
        """Format officiel `branding` de /v2/scrape (couleurs, polices, logo calculés par Firecrawl
        sur la page rendue). Sert de secours quand notre rendu Playwright est refusé par le site (403)."""
        self._before(ctx, "firecrawl_scrape", url)
        body = {"url": url, "formats": ["branding"], "timeout": self.cfg["scrape_timeout_ms"]}
        data = await self._post("/scrape", body, timeout=self.cfg["scrape_timeout_ms"] / 1000 + 15)
        self._after(ctx, "firecrawl_scrape")
        doc = data.get("data") or {}
        status = (doc.get("metadata") or {}).get("statusCode")
        if isinstance(status, int) and status >= 400:
            code = ErrorCode.blocked_by_site if status in (401, 403, 429) else ErrorCode.provider_error
            raise AppError(code, f"firecrawl branding {url} : HTTP {status}", False, "firecrawl")
        branding = doc.get("branding")
        return branding if isinstance(branding, dict) else {}

    async def search(self, query: str, *, max_results: int, ctx: ProviderCallContext) -> list[SearchHit]:
        self._before(ctx, "firecrawl_search")
        data = await self._post("/search", {"query": query[:500], "limit": max(1, min(max_results, 100))})
        self._after(ctx, "firecrawl_search")
        return parse_search(data, query)


def parse_map(data: dict[str, Any]) -> list[dict[str, str | None]]:
    links = []
    for item in data.get("links") or []:
        if isinstance(item, str):  # tolérance : ancien format v1 (liste de chaînes)
            links.append({"url": item, "title": None, "description": None})
        elif isinstance(item, dict) and item.get("url"):
            links.append(
                {"url": item["url"], "title": item.get("title"), "description": item.get("description")}
            )
    return links


def parse_scrape(data: dict[str, Any], requested_url: str, duration_ms: int) -> ScrapeResult:
    doc = data.get("data") or {}
    metadata = doc.get("metadata") or {}
    status = metadata.get("statusCode")
    if metadata.get("error") or (isinstance(status, int) and status >= 400):
        code = ErrorCode.blocked_by_site if status in (401, 403, 429) else ErrorCode.provider_error
        if status == 404:
            code = ErrorCode.not_found
        raise AppError(
            code,
            f"firecrawl scrape {requested_url} : HTTP {status} {metadata.get('error') or ''}".strip(),
            False,
            "firecrawl",
        )
    return ScrapeResult(
        url=requested_url,
        final_url=metadata.get("url") or metadata.get("sourceURL") or requested_url,
        status_code=status,
        html=doc.get("html"),
        markdown=doc.get("markdown"),
        links=[link for link in doc.get("links") or [] if isinstance(link, str)],
        metadata=metadata,
        provider="firecrawl",
        duration_ms=duration_ms,
    )


def parse_search(data: dict[str, Any], query: str) -> list[SearchHit]:
    payload = data.get("data")
    web = (
        payload.get("web", []) if isinstance(payload, dict) else payload or []
    )  # v2 : data.web[] ; v1 : data[]
    return [
        SearchHit(
            url=item["url"],
            title=item.get("title"),
            snippet=item.get("description"),
            score=None,
            provider="firecrawl_search",
            query=query,
            rank=rank,
        )
        for rank, item in enumerate(web, start=1)
        if item.get("url")
    ]
