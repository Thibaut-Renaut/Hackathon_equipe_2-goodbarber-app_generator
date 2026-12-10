"""Client MCP GoodBarber : OAuth (PKCE, échange, refresh) et JSON-RPC (JSON / SSE), sans réseau."""

from __future__ import annotations

import base64
import hashlib
import json
import time
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
import respx

from app.core.config import Settings
from app.core.errors import AppError, ErrorCode
from app.providers.goodbarber.mcp import GoodBarberMcpAuth, GoodBarberMcpClient, pkce_pair

BASE = "https://mcp.goodbarber.dev/v2/1234567"
MCP = f"{BASE}/mcp"
META = {
    "authorization_endpoint": f"{BASE}/authorize",
    "token_endpoint": f"{BASE}/token",
    "registration_endpoint": f"{BASE}/register",
}


@pytest.fixture
def auth(client, tmp_path) -> GoodBarberMcpAuth:
    settings = Settings(goodbarber_api_key="gb-FAKE", goodbarber_app_id="1234567")
    return GoodBarberMcpAuth(client=client, settings=settings, store_path=tmp_path / "oauth.json")


def connect(auth: GoodBarberMcpAuth, expires_in: float = 3600) -> None:
    auth._save(
        {
            "client_id": "cid",
            "redirect_uri": "http://127.0.0.1:8765/callback",
            "access_token": "AT-1",
            "refresh_token": "RT-1",
            "expires_at": time.time() + expires_in,
        }
    )


def test_pkce_challenge_is_s256_of_verifier():
    verifier, challenge = pkce_pair()
    expected = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    assert challenge == expected and 43 <= len(verifier) <= 128


@respx.mock
async def test_register_then_authorization_url(auth):
    respx.get(f"{BASE}/.well-known/oauth-authorization-server").mock(
        return_value=httpx.Response(200, json=META)
    )
    reg = respx.post(f"{BASE}/register").mock(return_value=httpx.Response(201, json={"client_id": "cid"}))
    client_id = await auth.register("http://127.0.0.1:8765/callback")
    assert client_id == "cid"
    assert json.loads(reg.calls.last.request.read())["token_endpoint_auth_method"] == "none"
    url = await auth.authorization_url(client_id, "http://127.0.0.1:8765/callback", "CHAL", "STATE")
    q = parse_qs(urlsplit(url).query)
    assert q["code_challenge_method"] == ["S256"] and q["resource"] == [MCP] and q["state"] == ["STATE"]
    # Le client enregistré est réutilisé (pas de second /register).
    assert await auth.register("http://127.0.0.1:8765/callback") == "cid" and reg.call_count == 1


@respx.mock
async def test_exchange_stores_tokens(auth):
    auth._save({"client_id": "cid", "redirect_uri": "http://127.0.0.1:8765/callback"})
    respx.get(f"{BASE}/.well-known/oauth-authorization-server").mock(
        return_value=httpx.Response(200, json=META)
    )
    token = respx.post(f"{BASE}/token").mock(
        return_value=httpx.Response(
            200, json={"access_token": "AT", "refresh_token": "RT", "expires_in": 3600}
        )
    )
    await auth.exchange("CODE", "VERIFIER")
    sent = parse_qs(token.calls.last.request.read().decode())
    assert sent["grant_type"] == ["authorization_code"] and sent["code_verifier"] == ["VERIFIER"]
    assert auth.load()["refresh_token"] == "RT" and auth.is_connected()


@respx.mock
async def test_initialize_parses_sse_and_keeps_session(auth):
    connect(auth)
    sse = (
        'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-06-18",'
        '"serverInfo":{"name":"gb"}}}\n\n'
    )
    route = respx.post(MCP).mock(
        side_effect=[
            httpx.Response(
                200, text=sse, headers={"content-type": "text/event-stream", "mcp-session-id": "S1"}
            ),
            httpx.Response(202),
            httpx.Response(
                200, json={"jsonrpc": "2.0", "id": 2, "result": {"tools": [{"name": "content_add"}]}}
            ),
        ]
    )
    mcp = GoodBarberMcpClient(auth)
    await mcp.initialize()
    assert mcp.session_id == "S1"
    assert [t["name"] for t in await mcp.list_tools()] == ["content_add"]
    assert route.calls.last.request.headers["Mcp-Session-Id"] == "S1"
    assert route.calls.last.request.headers["Authorization"] == "Bearer AT-1"


@respx.mock
async def test_expired_token_is_refreshed_before_call(auth):
    connect(auth, expires_in=-10)
    respx.get(f"{BASE}/.well-known/oauth-authorization-server").mock(
        return_value=httpx.Response(200, json=META)
    )
    respx.post(f"{BASE}/token").mock(
        return_value=httpx.Response(200, json={"access_token": "AT-2", "expires_in": 60})
    )
    route = respx.post(MCP).mock(
        return_value=httpx.Response(200, json={"jsonrpc": "2.0", "id": 1, "result": {}})
    )
    await GoodBarberMcpClient(auth)._rpc("tools/list")
    assert route.calls.last.request.headers["Authorization"] == "Bearer AT-2"
    assert auth.load()["refresh_token"] == "RT-1"  # conservé si le serveur n'en renvoie pas


@respx.mock
async def test_tool_error_is_reported_without_retry(auth):
    connect(auth)
    route = respx.post(MCP).mock(
        return_value=httpx.Response(
            200,
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "result": {
                    "isError": True,
                    "content": [{"type": "text", "text": "Refused (invalid_value): title"}],
                },
            },
        )
    )
    with pytest.raises(AppError) as exc:
        await GoodBarberMcpClient(auth).call_tool("content_add", {"type": "article"})
    assert exc.value.code == ErrorCode.provider_error and "invalid_value" in exc.value.message
    assert route.call_count == 1


async def test_not_connected_is_auth_error(auth):
    with pytest.raises(AppError) as exc:
        await auth.access_token()
    assert exc.value.code == ErrorCode.auth_error
