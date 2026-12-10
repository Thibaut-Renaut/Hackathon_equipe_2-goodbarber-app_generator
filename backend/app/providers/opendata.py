"""Client Data Fair (data.corsica) : API publique sans clé, endpoints vérifiés le 2026-12-10."""

from __future__ import annotations

from typing import Any

from app.core.http import request_json
from app.providers._common import HttpProvider
from app.providers.base import ProviderCallContext


class DataFairClient(HttpProvider):
    name = "data_fair"
    config_key = "open_data"

    async def search_datasets(
        self, base_url: str, q: str, size: int, ctx: ProviderCallContext
    ) -> list[dict[str, Any]]:
        url = f"{base_url.rstrip('/')}/datasets"
        self._before(ctx, "open_data_search", url)
        data = await request_json(
            self.client,
            "GET",
            url,
            provider="data_fair",
            timeout=self.cfg["timeout_seconds"],
            params={"q": q, "size": size, "select": "id,title,description,license,topics,count,updatedAt"},
        )
        self._after(ctx, "open_data_search")
        return data.get("results") or []

    async def lines(
        self,
        base_url: str,
        dataset_id: str,
        *,
        q: str | None,
        size: int,
        after: str | None = None,
        ctx: ProviderCallContext,
    ) -> dict[str, Any]:
        """Retourne {total, next, results[]} ; paginer avec `after` (pas de page/offset)."""
        url = f"{base_url.rstrip('/')}/datasets/{dataset_id}/lines"
        self._before(ctx, "open_data_lines", url)
        params: dict[str, Any] = {"size": size}
        if q:
            params["q"] = q
        if after:
            params["after"] = after
        data = await request_json(
            self.client, "GET", url, provider="data_fair", timeout=self.cfg["timeout_seconds"], params=params
        )
        self._after(ctx, "open_data_lines")
        return {"total": data.get("total"), "next": data.get("next"), "results": data.get("results") or []}
