"""Passerelle GoodBarber unique pour le pipeline : API Builder + MCP, toujours derrière la PolicyGuard.

- lecture  : outil `goodbarber_read`  (nœuds goodbarber_capabilities, sync_planner, goodbarber_sync, qa) ;
- écriture : outil `goodbarber_write` (nœud goodbarber_sync seulement, après approbation humaine) ;
- MCP sans clé d'idempotence : aucune nouvelle tentative automatique en écriture (vérification par
  relecture) ;
- le lien d'aperçu porte un jeton : il est rendu à l'appelant pour une capture immédiate, jamais stocké ni
  loggé.
Les tests utilisent un double qui respecte le protocole `GoodBarberGateway`.
"""

from __future__ import annotations

import json
from typing import Any, Protocol

from app.core.errors import AppError, ErrorCode
from app.core.policy import PolicyGuard
from app.providers.base import ProviderCallContext
from app.providers.goodbarber.builder import GoodBarberBuilderClient, app_target
from app.providers.goodbarber.mcp import GoodBarberMcpAuth, GoodBarberMcpClient

TOOL_READ = "goodbarber_read"
TOOL_WRITE = "goodbarber_write"


def mcp_payload(result: dict[str, Any]) -> dict[str, Any]:
    """Contenu JSON d'une réponse MCP (structuredContent, ou texte JSON)."""
    if isinstance(result.get("structuredContent"), dict):
        return result["structuredContent"]
    text = " ".join(c.get("text", "") for c in result.get("content", []) if c.get("type") == "text")
    try:
        data = json.loads(text)
    except ValueError:
        return {"text": text}
    return data if isinstance(data, dict) else {"data": data}


class GoodBarberGateway(Protocol):
    async def list_sections(self, ctx: ProviderCallContext) -> list[dict[str, Any]]: ...

    async def article_sections(self, ctx: ProviderCallContext) -> list[dict[str, Any]]: ...

    async def list_articles(self, category_id: int, ctx: ProviderCallContext) -> list[dict[str, Any]]: ...

    async def get_values(self, function_id: str, ctx: ProviderCallContext) -> dict[str, Any]: ...

    async def call_function(
        self, function_id: str, options: dict[str, Any], idempotency_key: str, ctx: ProviderCallContext
    ) -> dict[str, Any]: ...

    async def mcp_write(
        self, tool: str, arguments: dict[str, Any], ctx: ProviderCallContext
    ) -> dict[str, Any]: ...

    async def preview_link(self, ctx: ProviderCallContext, page: str | None = None) -> str | None: ...

    async def aclose(self) -> None: ...


class LiveGoodBarberGateway:
    def __init__(self, *, guard: PolicyGuard | None = None) -> None:
        self.guard = guard or PolicyGuard()
        self.builder = GoodBarberBuilderClient(guard=self.guard)
        self._auth: GoodBarberMcpAuth | None = None
        self._mcp: GoodBarberMcpClient | None = None

    async def _client(self) -> GoodBarberMcpClient:
        if self._mcp is None:
            self._auth = GoodBarberMcpAuth()
            self._mcp = GoodBarberMcpClient(self._auth)
            await self._mcp.initialize()
        return self._mcp

    async def _mcp_call(
        self, tool: str, arguments: dict[str, Any], ctx: ProviderCallContext, *, write: bool
    ) -> dict:
        self.guard.authorize(ctx, TOOL_WRITE if write else TOOL_READ)
        ctx.cost.check_budget(ctx.run_id)
        result = await (await self._client()).call_tool(tool, arguments)
        ctx.cost.record_provider(ctx.run_id, ctx.node_id, TOOL_WRITE if write else TOOL_READ)
        return result

    async def list_sections(self, ctx: ProviderCallContext) -> list[dict[str, Any]]:
        return await self.builder.list_sections(ctx)

    async def article_sections(self, ctx: ProviderCallContext) -> list[dict[str, Any]]:
        data = mcp_payload(
            await self._mcp_call(
                "content_get", {"type": "section", "section_type": "article"}, ctx, write=False
            )
        )
        return list(data.get("sections") or [])

    async def list_articles(self, category_id: int, ctx: ProviderCallContext) -> list[dict[str, Any]]:
        data = mcp_payload(
            await self._mcp_call(
                "content_get",
                {"type": "article", "category_ids": [int(category_id)], "per_page": 50},
                ctx,
                write=False,
            )
        )
        return list(data.get("items") or [])

    async def get_values(self, function_id: str, ctx: ProviderCallContext) -> dict[str, Any]:
        return await self.builder.get_values(app_target(), function_id, ctx)

    async def call_function(
        self, function_id: str, options: dict[str, Any], idempotency_key: str, ctx: ProviderCallContext
    ) -> dict[str, Any]:
        return await self.builder.call_function(
            app_target(), function_id, options, idempotency_key=idempotency_key, ctx=ctx
        )

    async def mcp_write(
        self, tool: str, arguments: dict[str, Any], ctx: ProviderCallContext
    ) -> dict[str, Any]:
        return mcp_payload(await self._mcp_call(tool, arguments, ctx, write=True))

    async def preview_link(self, ctx: ProviderCallContext, page: str | None = None) -> str | None:
        args: dict[str, Any] = {"device": "phone"}
        if page:
            args["page"] = page
        result = await self._mcp_call("myapp_get_preview", args, ctx, write=False)
        meta = (result.get("_meta") or {}).get("myapp/preview") or {}
        link = meta.get("link")
        return link if isinstance(link, str) and link.startswith("https://") else None

    async def aclose(self) -> None:
        await self.builder.aclose()
        if self._auth is not None:
            await self._auth.client.aclose()


def require_ok(response: dict[str, Any], what: str) -> dict[str, Any]:
    if response.get("status") not in (None, "ok"):
        raise AppError(
            ErrorCode.provider_error, f"GoodBarber {what} : réponse inattendue", False, "goodbarber"
        )
    return response
