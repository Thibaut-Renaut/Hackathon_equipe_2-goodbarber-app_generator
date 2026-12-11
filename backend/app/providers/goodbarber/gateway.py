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
from app.providers.goodbarber.builder import GoodBarberBuilderClient, app_target, section_target
from app.providers.goodbarber.mcp import GoodBarberMcpAuth, GoodBarberMcpClient

TOOL_READ = "goodbarber_read"
TOOL_WRITE = "goodbarber_write"


def mcp_payload(result: dict[str, Any]) -> dict[str, Any]:
    """Contenu JSON d'une réponse MCP (structuredContent, ou texte JSON)."""
    structured = result.get("structuredContent")
    text = " ".join(c.get("text", "") for c in result.get("content", []) if c.get("type") == "text")
    if isinstance(structured, dict):
        # myapp_get_app : structuredContent = simple résumé (counts…) ; le détail est en JSON dans « text ».
        inner = structured.get("text")
        if isinstance(inner, str):
            detail = _first_json(inner)
            if isinstance(detail, dict):
                return {**detail, **{k: v for k, v in structured.items() if k not in detail and k != "text"}}
        return structured
    data = _first_json(text)
    if data is None:
        return {"text": text}
    return data if isinstance(data, dict) else {"data": data}


def _first_json(text: str) -> Any:
    # Le serveur peut faire précéder le JSON d'une phrase (« Next step: Changed outside this conversation… »
    # quand l'app a été modifiée ailleurs, ex. par la Builder API) : on lit le premier document JSON du texte.
    decoder = json.JSONDecoder()
    for start in (i for i, ch in enumerate(text) if ch in "{["):
        try:
            return decoder.raw_decode(text, start)[0]
        except ValueError:
            continue
    return None


class GoodBarberGateway(Protocol):
    async def list_sections(self, ctx: ProviderCallContext) -> list[dict[str, Any]]: ...

    async def article_sections(self, ctx: ProviderCallContext) -> list[dict[str, Any]]: ...

    async def content_sections(self, kind: str, ctx: ProviderCallContext) -> list[dict[str, Any]]: ...

    async def list_articles(self, category_id: int, ctx: ProviderCallContext) -> list[dict[str, Any]]: ...

    async def list_content(
        self,
        kind: str,
        ctx: ProviderCallContext,
        *,
        category_id: int | None = None,
        section_id: int | None = None,
    ) -> list[dict[str, Any]]: ...

    async def page_blocks(self, page_id: int, ctx: ProviderCallContext) -> list[dict[str, Any]]: ...

    async def home_block_of(self, section_id: int, ctx: ProviderCallContext) -> int | None: ...

    async def app_overview(self, ctx: ProviderCallContext) -> dict[str, Any]: ...

    async def mcp_options(
        self, target: dict[str, Any], intent: str, ctx: ProviderCallContext, *, query: str | None = None
    ) -> dict[str, Any]: ...

    async def get_values(
        self, function_id: str, ctx: ProviderCallContext, *, section_id: int | None = None
    ) -> dict[str, Any]: ...

    async def call_function(
        self,
        function_id: str,
        options: dict[str, Any],
        idempotency_key: str,
        ctx: ProviderCallContext,
        *,
        section_id: int | None = None,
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
        return await self.content_sections("article", ctx)

    async def content_sections(self, kind: str, ctx: ProviderCallContext) -> list[dict[str, Any]]:
        data = mcp_payload(
            await self._mcp_call("content_get", {"type": "section", "section_type": kind}, ctx, write=False)
        )
        return list(data.get("sections") or [])

    async def list_articles(self, category_id: int, ctx: ProviderCallContext) -> list[dict[str, Any]]:
        return await self.list_content("article", ctx, category_id=category_id)

    async def list_content(
        self,
        kind: str,
        ctx: ProviderCallContext,
        *,
        category_id: int | None = None,
        section_id: int | None = None,
    ) -> list[dict[str, Any]]:
        args: dict[str, Any] = {"type": kind, "per_page": 50}
        if category_id is not None:
            args["category_ids"] = [int(category_id)]
        if section_id is not None:
            args["section_id"] = int(section_id)
        data = mcp_payload(await self._mcp_call("content_get", args, ctx, write=False))
        return list(data.get("items") or [])

    async def app_overview(self, ctx: ProviderCallContext) -> dict[str, Any]:
        """myapp_get_app sans cible : pages (avec leurs menu_items), menu, blocs d'accueil."""
        return mcp_payload(await self._mcp_call("myapp_get_app", {}, ctx, write=False))

    async def mcp_options(
        self, target: dict[str, Any], intent: str, ctx: ProviderCallContext, *, query: str | None = None
    ) -> dict[str, Any]:
        """Réglages d'une cible pour un intent (valeurs actuelles) ; avec query, icônes trouvées (ADR-080)."""
        args: dict[str, Any] = {"target": target, "intent": intent}
        if query:
            args |= {"include": ["icons"], "query": query}
        return mcp_payload(await self._mcp_call("myapp_get_app", args, ctx, write=False))

    async def home_block_of(self, section_id: int, ctx: ProviderCallContext) -> int | None:
        """Bloc d'accueil (widget, = rubrique Builder) des contenus d'une rubrique : premier bloc `content` de
        myapp_get_app dont `page` est la rubrique (vérifié en réel, ADR-077)."""
        app = mcp_payload(await self._mcp_call("myapp_get_app", {}, ctx, write=False))
        ids = [
            int(b["id"])
            for b in app.get("home_blocks") or []
            if b.get("type") == "content"
            and str(b.get("page")) == str(section_id)
            and str(b.get("id")).isdigit()
        ]
        return min(ids) if ids else None

    async def page_blocks(self, page_id: int, ctx: ProviderCallContext) -> list[dict[str, Any]]:
        data = mcp_payload(
            await self._mcp_call(
                "content_get",
                {"type": "page", "content_id": int(page_id), "with_blocks": True},
                ctx,
                write=False,
            )
        )
        return list((data.get("blocks") or {}).get("items") or [])

    async def get_values(
        self, function_id: str, ctx: ProviderCallContext, *, section_id: int | None = None
    ) -> dict[str, Any]:
        target = app_target() if section_id is None else section_target(section_id)
        return await self.builder.get_values(target, function_id, ctx)

    async def call_function(
        self,
        function_id: str,
        options: dict[str, Any],
        idempotency_key: str,
        ctx: ProviderCallContext,
        *,
        section_id: int | None = None,
    ) -> dict[str, Any]:
        target = app_target() if section_id is None else section_target(section_id)
        return await self.builder.call_function(
            target, function_id, options, idempotency_key=idempotency_key, ctx=ctx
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
