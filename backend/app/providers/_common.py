from __future__ import annotations

from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.core.policy import PolicyGuard
from app.providers.base import ProviderCallContext


class HttpProvider:
    """Base des clients HTTP : client partagé, PolicyGuard, réglages de config/providers.json."""

    config_key: str

    def __init__(
        self,
        *,
        client: httpx.AsyncClient | None = None,
        guard: PolicyGuard | None = None,
        settings: Settings | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.cfg: dict[str, Any] = self.settings.config["providers"][self.config_key]
        self.client = client or httpx.AsyncClient()
        self.guard = guard or PolicyGuard()

    def _before(self, ctx: ProviderCallContext, tool: str, url: str | None = None) -> None:
        self.guard.authorize(ctx, tool, url)
        ctx.cost.check_budget(ctx.run_id)

    @staticmethod
    def _after(ctx: ProviderCallContext, tool: str, count: int = 1) -> None:
        ctx.cost.record_provider(ctx.run_id, ctx.node_id, tool, count)
        ctx.cost.check_budget(ctx.run_id)

    async def aclose(self) -> None:
        await self.client.aclose()
