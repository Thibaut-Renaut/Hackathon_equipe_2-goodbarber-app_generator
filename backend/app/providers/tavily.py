"""Tavily — recherche web (POST /search, Authorization: Bearer). Format vérifié le 2026-12-10."""

from __future__ import annotations

from typing import Any

from app.core.http import request_json, require_key
from app.providers._common import HttpProvider
from app.providers.base import ProviderCallContext, SearchHit

TOOL = "tavily_search"


class TavilyProvider(HttpProvider):
    name = "tavily"
    config_key = "tavily"

    async def search(
        self,
        query: str,
        *,
        max_results: int,
        ctx: ProviderCallContext,
        topic: str = "general",
        include_domains: list[str] | None = None,
        exclude_domains: list[str] | None = None,
    ) -> list[SearchHit]:
        key = require_key(self.settings.tavily_api_key, "tavily", "TAVILY_API_KEY")
        self._before(ctx, TOOL)
        body: dict[str, Any] = {
            "query": query,
            "max_results": max(1, min(max_results, self.cfg["max_results_cap"])),
            "search_depth": self.cfg["search_depth"],
            "topic": topic,
            "include_answer": False,
            "include_raw_content": False,
            "include_published_date": True,
        }
        if include_domains:
            body["include_domains"] = include_domains
        if exclude_domains:
            body["exclude_domains"] = exclude_domains
        data = await request_json(
            self.client,
            "POST",
            f"{self.cfg['base_url']}/search",
            provider="tavily",
            timeout=self.cfg["timeout_seconds"],
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json=body,
        )
        self._after(ctx, TOOL)
        return parse_search(data, query)


def parse_search(data: dict[str, Any], query: str) -> list[SearchHit]:
    return [
        SearchHit(
            url=item["url"],
            title=item.get("title"),
            snippet=item.get("content"),
            score=item.get("score"),
            provider="tavily",
            query=query,
            rank=rank,
            published_at=item.get("published_date"),
            raw={"favicon": item.get("favicon")},
        )
        for rank, item in enumerate(data.get("results") or [], start=1)
        if item.get("url")
    ]
