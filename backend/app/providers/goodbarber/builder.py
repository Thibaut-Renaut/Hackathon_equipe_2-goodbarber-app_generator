"""Client de la GoodBarber Builder API (Classic) : structure et design de l'app.

Faits vérifiés au spike P01 (2026-12-10, doc officielle + appels réels) :
- base : https://classic.goodbarber.dev/myappapi/v1/apps/{app_id} ; ``Authorization: Bearer <clé myapp>`` ;
- lecture : GET /sections, /sections/{id}, /app, /functions, /functions/{id}, /journal ;
- écriture : POST <cible>/functions/{function_id} avec ``{"options": {...}}`` ; cible = app, section ou
  élément de navigation ; chaque écriture est une étape du journal (undo/redo) ;
- ``Idempotency-Key`` obligatoire de notre côté sur chaque POST : un renvoi avec la même clé ne réécrit pas,
  ce qui rend sûrs les retries après timeout / 5xx ;
- l'API ne redirige jamais : on ne suit pas les redirections (l'en-tête Authorization serait perdu).
"""

from __future__ import annotations

from typing import Any

import httpx

from app.core.config import Settings
from app.core.errors import AppError, ErrorCode
from app.core.http import request_json, require_key
from app.core.policy import PolicyGuard
from app.providers._common import HttpProvider
from app.providers.base import ProviderCallContext

PROVIDER = "goodbarber"
TOOL_READ = "goodbarber_read"
TOOL_WRITE = "goodbarber_write"


def app_target() -> str:
    return "app"


def section_target(section_id: int) -> str:
    return f"sections/{int(section_id)}"


def navigation_target(mode: str, item_id: str) -> str:
    return f"navigation/{mode}/items/{item_id}"


class GoodBarberBuilderClient(HttpProvider):
    config_key = "goodbarber"

    def __init__(
        self,
        *,
        client: httpx.AsyncClient | None = None,
        guard: PolicyGuard | None = None,
        settings: Settings | None = None,
    ) -> None:
        super().__init__(
            client=client or httpx.AsyncClient(follow_redirects=False), guard=guard, settings=settings
        )
        app_id = self.settings.goodbarber_app_id
        if not app_id or not str(app_id).isdigit():
            raise AppError(
                ErrorCode.auth_error, "GOODBARBER_APP_ID absent ou non numérique (.env)", False, PROVIDER
            )
        self.app_id = str(app_id)
        self.base_url = self.cfg["builder_base_url"].format(app_id=self.app_id)

    # -- transport -------------------------------------------------------------------------------

    def _headers(self) -> dict[str, str]:
        key = require_key(self.settings.goodbarber_api_key, PROVIDER, "GOODBARBER_API_KEY")
        return {"Authorization": f"Bearer {key}", "Accept": "application/json"}

    async def _get(
        self, path: str, ctx: ProviderCallContext | None, params: dict[str, Any] | None = None
    ) -> Any:
        if ctx is not None:
            self._before(ctx, TOOL_READ)
        data = await request_json(
            self.client,
            "GET",
            f"{self.base_url}/{path.lstrip('/')}",
            provider=PROVIDER,
            timeout=self.cfg["timeout_seconds"],
            headers=self._headers(),
            params=params,
            max_retries=self.cfg["max_retries"],
        )
        if ctx is not None:
            self._after(ctx, TOOL_READ)
        return data

    async def _post(
        self, path: str, body: dict[str, Any], idempotency_key: str, ctx: ProviderCallContext | None
    ) -> Any:
        if not idempotency_key or not idempotency_key.isascii() or not 1 <= len(idempotency_key) <= 255:
            raise AppError(
                ErrorCode.internal, "Idempotency-Key obligatoire (1 à 255 caractères ASCII)", False
            )
        if ctx is not None:
            self._before(ctx, TOOL_WRITE)
        # Même clé à chaque nouvel essai : l'API renvoie alors le premier résultat sans réécrire.
        data = await request_json(
            self.client,
            "POST",
            f"{self.base_url}/{path.lstrip('/')}",
            provider=PROVIDER,
            timeout=self.cfg["timeout_seconds"],
            headers={**self._headers(), "Idempotency-Key": idempotency_key},
            json=body,
            max_retries=self.cfg["max_retries"],
        )
        if ctx is not None:
            self._after(ctx, TOOL_WRITE)
        return data

    # -- lecture ---------------------------------------------------------------------------------

    async def list_sections(self, ctx: ProviderCallContext | None = None) -> list[dict[str, Any]]:
        return (await self._get("sections", ctx))["sections"]

    async def get_section(self, section_id: int, ctx: ProviderCallContext | None = None) -> dict[str, Any]:
        return await self._get(section_target(section_id), ctx)

    async def get_app(self, ctx: ProviderCallContext | None = None) -> dict[str, Any]:
        return await self._get("app", ctx)

    async def list_functions(self, ctx: ProviderCallContext | None = None) -> list[dict[str, Any]]:
        return (await self._get("functions", ctx))["functions"]

    async def get_function_spec(
        self, function_id: str, ctx: ProviderCallContext | None = None
    ) -> dict[str, Any]:
        return await self._get(f"functions/{function_id}", ctx)

    async def get_values(
        self, target: str, function_id: str, ctx: ProviderCallContext | None = None
    ) -> dict[str, Any]:
        return await self._get(f"{target}/functions/{function_id}", ctx)

    async def journal(self, limit: int = 20, ctx: ProviderCallContext | None = None) -> list[dict[str, Any]]:
        return (await self._get("journal", ctx, params={"limit": limit}))["steps"]

    async def get_step(self, step_id: int, ctx: ProviderCallContext | None = None) -> dict[str, Any]:
        return (await self._get(f"journal/{int(step_id)}", ctx))["step"]

    # -- écriture (jamais appelée sans approbation humaine : voir SyncService / gb_spike --allow-write) --

    async def call_function(
        self,
        target: str,
        function_id: str,
        options: dict[str, Any],
        *,
        idempotency_key: str,
        ctx: ProviderCallContext | None = None,
    ) -> dict[str, Any]:
        return await self._post(
            f"{target}/functions/{function_id}", {"options": options}, idempotency_key, ctx
        )

    async def undo(
        self, step_id: int, *, idempotency_key: str, ctx: ProviderCallContext | None = None
    ) -> dict[str, Any]:
        return await self._post(f"journal/{int(step_id)}/undo", {}, idempotency_key, ctx)

    # -- interface générique GoodBarberClient (mission P01) --------------------------------------

    async def list_tools(self, ctx: ProviderCallContext | None = None) -> list[dict[str, Any]]:
        return await self.list_functions(ctx)

    async def call(self, tool_name: str, args: dict[str, Any], ctx: ProviderCallContext | None = None) -> Any:
        """args = {"target": "app" | "sections/<id>" | ..., "options": {...}, "idempotency_key": "..."}."""
        return await self.call_function(
            args["target"], tool_name, args["options"], idempotency_key=args["idempotency_key"], ctx=ctx
        )
