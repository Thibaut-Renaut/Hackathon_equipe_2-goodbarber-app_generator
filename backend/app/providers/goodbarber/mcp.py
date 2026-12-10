"""Client du serveur MCP GoodBarber : OAuth 2.1 + JSON-RPC « Streamable HTTP », en httpx (ADR-037).

Vérifié au spike P01 (2026-12-10) :
- endpoint par app : https://mcp.goodbarber.dev/v2/{app_id}/mcp ; la clé API brute est refusée (401) ;
- serveur d'autorisation : {mcp_base}/.well-known/oauth-authorization-server → /authorize, /token, /register,
  /revoke ; enregistrement dynamique ; PKCE S256 ; client public (pas de secret) ; refresh_token.

Une seule intervention humaine : ouvrir l'URL d'autorisation et y coller la clé API GoodBarber. Les jetons
sont ensuite stockés dans data/secrets/ (ignoré par git, jamais journalisé) et renouvelés automatiquement.

Les outils MCP n'ont pas de clé d'idempotence : un appel d'écriture n'est jamais renvoyé automatiquement ;
après un timeout, relire l'état (content_get) avant toute nouvelle tentative.
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import re
import secrets
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx

from app.core.config import Settings, get_settings
from app.core.errors import AppError, ErrorCode

log = logging.getLogger(__name__)

PROVIDER = "goodbarber_mcp"
SCOPE = "myapp:read myapp:write"
PROTOCOL_VERSION = "2025-06-18"


_JWT = re.compile(r"eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+")
_SECRET_KEYS = {"token", "access_token", "refresh_token", "data_url", "link", "url"}
REDACTED = "<redacted>"


def redact_secrets(value: Any) -> Any:
    """Copie d'une réponse MCP sans secret : jetons JWT et liens d'aperçu (qui portent le jeton) masqués.

    À appliquer avant toute écriture sur disque, dans un événement ou une trace (CLAUDE.md : aucun secret)."""
    if isinstance(value, dict):
        return {
            k: (REDACTED if k in _SECRET_KEYS and isinstance(v, str) and v else redact_secrets(v))
            for k, v in value.items()
        }
    if isinstance(value, list):
        return [redact_secrets(v) for v in value]
    if isinstance(value, str):
        text = _JWT.sub(REDACTED, value)
        return re.sub(r"https?://\S*(?:token|preview)\S*", REDACTED, text)
    return value


def pkce_pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)[:96]
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


class GoodBarberMcpAuth:
    """Enregistrement du client, autorisation PKCE, échange et renouvellement des jetons."""

    def __init__(
        self,
        *,
        client: httpx.AsyncClient | None = None,
        settings: Settings | None = None,
        store_path: Path | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        cfg = self.settings.config["providers"]["goodbarber"]
        app_id = str(self.settings.goodbarber_app_id or "")
        if not app_id.isdigit():
            raise AppError(
                ErrorCode.auth_error, "GOODBARBER_APP_ID absent ou non numérique (.env)", False, PROVIDER
            )
        self.mcp_url = cfg["mcp_url"].format(app_id=app_id)
        self.base = self.mcp_url.rsplit("/mcp", 1)[0]
        self.timeout = cfg["timeout_seconds"]
        self.client = client or httpx.AsyncClient(follow_redirects=False)
        self.store_path = store_path or self.settings.data_dir / "secrets" / "goodbarber_oauth.json"
        self._meta: dict[str, Any] | None = None

    # -- stockage local (data/ est ignoré par git) ------------------------------------------------

    def load(self) -> dict[str, Any]:
        if self.store_path.exists():
            return json.loads(self.store_path.read_text(encoding="utf-8"))
        return {}

    def _save(self, data: dict[str, Any]) -> None:
        self.store_path.parent.mkdir(parents=True, exist_ok=True)
        self.store_path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    def is_connected(self) -> bool:
        return bool(self.load().get("refresh_token") or self.load().get("access_token"))

    # -- OAuth -------------------------------------------------------------------------------------

    async def _request(self, method: str, url: str, **kwargs: Any) -> dict[str, Any]:
        try:
            r = await self.client.request(method, url, timeout=self.timeout, **kwargs)
        except httpx.TimeoutException as exc:
            raise AppError(
                ErrorCode.timeout, "MCP GoodBarber : délai dépassé (OAuth)", True, PROVIDER
            ) from exc
        except httpx.TransportError as exc:
            raise AppError(
                ErrorCode.provider_error, f"MCP GoodBarber : réseau ({type(exc).__name__})", True, PROVIDER
            ) from exc
        if r.status_code >= 400:
            code = ErrorCode.auth_error if r.status_code in (400, 401, 403) else ErrorCode.provider_error
            # Corps d'erreur OAuth : error / error_description uniquement (jamais de jeton dedans).
            try:
                body = r.json()
                detail = f"{body.get('error', '')} {body.get('error_description', '')}".strip()
            except ValueError:
                detail = ""
            raise AppError(
                code, f"MCP GoodBarber OAuth : HTTP {r.status_code} {detail}", r.status_code >= 500, PROVIDER
            )
        return r.json()

    async def metadata(self) -> dict[str, Any]:
        if self._meta is None:
            self._meta = await self._request("GET", f"{self.base}/.well-known/oauth-authorization-server")
        return self._meta

    async def register(self, redirect_uri: str) -> str:
        stored = self.load()
        if stored.get("client_id") and stored.get("redirect_uri") == redirect_uri:
            return stored["client_id"]
        meta = await self.metadata()
        reg = await self._request(
            "POST",
            meta["registration_endpoint"],
            json={
                "client_name": "GoodBarber AI Builder (hackathon)",
                "redirect_uris": [redirect_uri],
                "grant_types": ["authorization_code", "refresh_token"],
                "response_types": ["code"],
                "token_endpoint_auth_method": "none",
                "scope": SCOPE,
            },
        )
        self._save({"client_id": reg["client_id"], "redirect_uri": redirect_uri})
        return reg["client_id"]

    async def authorization_url(self, client_id: str, redirect_uri: str, challenge: str, state: str) -> str:
        meta = await self.metadata()
        query = {
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "state": state,
            "scope": SCOPE,
            "resource": self.mcp_url,
        }
        return f"{meta['authorization_endpoint']}?{urlencode(query)}"

    def _store_tokens(self, tok: dict[str, Any]) -> None:
        stored = self.load()
        stored["access_token"] = tok["access_token"]
        if tok.get("refresh_token"):
            stored["refresh_token"] = tok["refresh_token"]
        stored["expires_at"] = time.time() + float(tok.get("expires_in") or 3600)
        self._save(stored)

    async def exchange(self, code: str, verifier: str) -> None:
        stored = self.load()
        meta = await self.metadata()
        tok = await self._request(
            "POST",
            meta["token_endpoint"],
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": stored["redirect_uri"],
                "client_id": stored["client_id"],
                "code_verifier": verifier,
                "resource": self.mcp_url,
            },
        )
        self._store_tokens(tok)
        log.info("MCP GoodBarber connecté (jetons enregistrés)", extra={"provider": PROVIDER})

    async def refresh(self) -> None:
        stored = self.load()
        if not stored.get("refresh_token"):
            raise AppError(
                ErrorCode.auth_error,
                "MCP GoodBarber non connecté : lancer gb_spike.py mcp-login",
                False,
                PROVIDER,
            )
        meta = await self.metadata()
        tok = await self._request(
            "POST",
            meta["token_endpoint"],
            data={
                "grant_type": "refresh_token",
                "refresh_token": stored["refresh_token"],
                "client_id": stored["client_id"],
                "resource": self.mcp_url,
            },
        )
        self._store_tokens(tok)

    async def access_token(self) -> str:
        stored = self.load()
        if not stored.get("access_token"):
            raise AppError(
                ErrorCode.auth_error,
                "MCP GoodBarber non connecté : lancer gb_spike.py mcp-login",
                False,
                PROVIDER,
            )
        if stored.get("expires_at", 0) - 60 < time.time():
            await self.refresh()
            stored = self.load()
        return stored["access_token"]


def _parse_rpc_body(response: httpx.Response, request_id: int) -> dict[str, Any]:
    """Réponse JSON directe ou flux SSE (« data: {...} ») : renvoie le message JSON-RPC de cet id."""
    if response.headers.get("content-type", "").startswith("text/event-stream"):
        for line in response.text.splitlines():
            if line.startswith("data:"):
                try:
                    msg = json.loads(line[5:].strip())
                except ValueError:
                    continue
                if isinstance(msg, dict) and msg.get("id") == request_id:
                    return msg
        raise AppError(
            ErrorCode.provider_error, "MCP GoodBarber : réponse SSE sans résultat", False, PROVIDER
        )
    return response.json()


class GoodBarberMcpClient:
    """Session MCP : initialize, tools/list, tools/call (aucun nouvel essai automatique en écriture)."""

    def __init__(self, auth: GoodBarberMcpAuth) -> None:
        self.auth = auth
        self.client = auth.client
        self.session_id: str | None = None
        self.protocol_version = PROTOCOL_VERSION
        self._next_id = 0
        self.server_info: dict[str, Any] = {}

    async def _post(self, payload: dict[str, Any], *, retry_auth: bool = True) -> httpx.Response:
        headers = {
            "Authorization": f"Bearer {await self.auth.access_token()}",
            "Accept": "application/json, text/event-stream",
            "Content-Type": "application/json",
        }
        if self.session_id:
            headers["Mcp-Session-Id"] = self.session_id
            headers["MCP-Protocol-Version"] = self.protocol_version
        try:
            r = await self.client.post(
                self.auth.mcp_url, json=payload, headers=headers, timeout=self.auth.timeout
            )
        except httpx.TimeoutException as exc:
            raise AppError(
                ErrorCode.timeout, "MCP GoodBarber : délai dépassé (état à relire)", False, PROVIDER
            ) from exc
        except httpx.TransportError as exc:
            raise AppError(
                ErrorCode.provider_error, f"MCP GoodBarber : réseau ({type(exc).__name__})", False, PROVIDER
            ) from exc
        if r.status_code == 401 and retry_auth:
            await self.auth.refresh()
            return await self._post(payload, retry_auth=False)
        if r.status_code >= 400:
            code = ErrorCode.auth_error if r.status_code in (401, 403) else ErrorCode.provider_error
            if r.status_code == 429:
                code = ErrorCode.rate_limited
            raise AppError(
                code, f"MCP GoodBarber : HTTP {r.status_code}", r.status_code in (429, 503), PROVIDER
            )
        return r

    async def _rpc(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        self._next_id += 1
        rid = self._next_id
        r = await self._post({"jsonrpc": "2.0", "id": rid, "method": method, "params": params or {}})
        if sid := r.headers.get("mcp-session-id"):
            self.session_id = sid
        msg = _parse_rpc_body(r, rid)
        if "error" in msg:
            err = msg["error"]
            raise AppError(
                ErrorCode.provider_error,
                f"MCP GoodBarber {method} : {err.get('message', err)}",
                False,
                PROVIDER,
            )
        return msg.get("result", {})

    async def initialize(self) -> dict[str, Any]:
        result = await self._rpc(
            "initialize",
            {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {},
                "clientInfo": {"name": "goodbarber-ai-builder", "version": "0.1"},
            },
        )
        self.protocol_version = result.get("protocolVersion", PROTOCOL_VERSION)
        self.server_info = result.get("serverInfo", {})
        await self._post({"jsonrpc": "2.0", "method": "notifications/initialized"})
        return result

    async def list_tools(self) -> list[dict[str, Any]]:
        tools: list[dict[str, Any]] = []
        cursor: str | None = None
        while True:
            result = await self._rpc("tools/list", {"cursor": cursor} if cursor else {})
            tools.extend(result.get("tools", []))
            cursor = result.get("nextCursor")
            if not cursor:
                return tools

    async def call_tool(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        result = await self._rpc("tools/call", {"name": name, "arguments": arguments})
        if result.get("isError"):
            text = " ".join(c.get("text", "") for c in result.get("content", []) if c.get("type") == "text")
            raise AppError(
                ErrorCode.provider_error, f"MCP GoodBarber {name} refusé : {text[:300]}", False, PROVIDER
            )
        return result
