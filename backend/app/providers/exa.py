"""Exa — recherche sémantique (POST /search). Format vérifié sur docs.exa.ai le 2026-12-10.

- Auth : en-tête x-api-key.
- /findSimilar est déprécié : `search_related` utilise /search avec une requête descriptive
  et excludeDomains (domaine officiel) pour trouver annuaires, partenaires, presse, concurrents.
- En type "auto", `score` n'est pas renvoyé : on conserve le rang.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

from app.core.errors import AppError, ErrorCode
from app.core.http import request_json, require_key
from app.providers._common import HttpProvider
from app.providers.base import ProviderCallContext, SearchHit

TOOL = "exa_search"


class ExaProvider(HttpProvider):
    name = "exa"
    config_key = "exa"

    async def search(
        self,
        query: str,
        *,
        max_results: int,
        ctx: ProviderCallContext,
        category: str | None = None,
        include_domains: list[str] | None = None,
        exclude_domains: list[str] | None = None,
    ) -> list[SearchHit]:
        if category is not None and category not in self.cfg["categories"]:
            raise AppError(ErrorCode.provider_error, f"exa : catégorie inconnue {category!r}", False, "exa")
        key = require_key(self.settings.exa_api_key, "exa", "EXA_API_KEY")
        self._before(ctx, TOOL)
        body: dict[str, Any] = {
            "query": query,
            "numResults": max(1, min(max_results, 100)),
            "type": self.cfg["search_type"],
            "contents": {"highlights": {"maxCharacters": self.cfg["highlights_max_characters"]}},
        }
        if category:
            body["category"] = category
        if include_domains:
            body["includeDomains"] = include_domains
        if exclude_domains and category != "people":  # people refuse excludeDomains (doc Exa)
            body["excludeDomains"] = exclude_domains
        data = await request_json(
            self.client,
            "POST",
            f"{self.cfg['base_url']}/search",
            provider="exa",
            timeout=self.cfg["timeout_seconds"],
            headers={"x-api-key": key, "Content-Type": "application/json"},
            json=body,
        )
        self._after(ctx, TOOL)
        return parse_search(data, query)

    async def search_related(
        self, official_url: str, description: str, *, max_results: int, ctx: ProviderCallContext
    ) -> list[SearchHit]:
        """Pages proches du site officiel (remplace /findSimilar, déprécié)."""
        domain = (urlsplit(official_url).hostname or "").removeprefix("www.")
        query = f"{description} — pages qui parlent de {domain} ou d'organisations similaires"
        return await self.search(
            query, max_results=max_results, ctx=ctx, exclude_domains=[domain] if domain else None
        )


def parse_search(data: dict[str, Any], query: str) -> list[SearchHit]:
    hits = []
    for rank, item in enumerate(data.get("results") or [], start=1):
        if not item.get("url"):
            continue
        highlights = item.get("highlights") or []
        snippet = " … ".join(h for h in highlights if h) or (item.get("text") or "")[:600] or None
        hits.append(
            SearchHit(
                url=item["url"],
                title=item.get("title"),
                snippet=snippet,
                score=item.get("score"),
                provider="exa",
                query=query,
                rank=rank,
                published_at=item.get("publishedDate"),
                raw={k: item.get(k) for k in ("id", "author", "favicon", "image")},
            )
        )
    return hits
