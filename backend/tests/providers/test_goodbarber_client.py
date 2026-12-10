"""Client GoodBarber Builder API : forme des appels, idempotence, erreurs, policy (respx, sans réseau)."""

from __future__ import annotations

import httpx
import pytest
import respx
from provider_helpers import make_ctx

from app.core.config import Settings
from app.core.errors import AppError, ErrorCode
from app.providers.goodbarber import GoodBarberBuilderClient, app_target, section_target

KEY = "gb-FAKE-KEY-123456"
BASE = "https://classic.goodbarber.dev/myappapi/v1/apps/1234567"


@pytest.fixture
def gb_settings() -> Settings:
    return Settings(goodbarber_api_key=KEY, goodbarber_app_id="1234567")


@pytest.fixture
def gb(gb_settings, client, guard) -> GoodBarberBuilderClient:
    return GoodBarberBuilderClient(client=client, guard=guard, settings=gb_settings)


@respx.mock
async def test_list_sections_sends_bearer_key(gb):
    route = respx.get(f"{BASE}/sections").mock(
        return_value=httpx.Response(200, json={"status": "ok", "sections": [{"id": 1, "name": "Home"}]})
    )
    assert await gb.list_sections() == [{"id": 1, "name": "Home"}]
    assert route.calls.last.request.headers["Authorization"] == f"Bearer {KEY}"


@respx.mock
async def test_call_function_posts_options_with_idempotency_key(gb):
    route = respx.post(f"{BASE}/app/functions/content.add_section").mock(
        return_value=httpx.Response(200, json={"status": "ok", "journal_id": 42})
    )
    resp = await gb.call_function(
        app_target(),
        "content.add_section",
        {"type": "GBModuleTypeArticle", "title": "News"},
        idempotency_key="k-1",
    )
    assert resp["journal_id"] == 42
    request = route.calls.last.request
    assert request.headers["Idempotency-Key"] == "k-1"
    assert request.read() == b'{"options":{"type":"GBModuleTypeArticle","title":"News"}}'


@respx.mock
async def test_write_retry_reuses_same_idempotency_key(gb):
    route = respx.post(f"{BASE}/{section_target(7)}/functions/article.header.update_design").mock(
        side_effect=[
            httpx.Response(503, json={"status": "error"}),
            httpx.Response(200, json={"status": "ok"}),
        ]
    )
    await gb.call_function(
        section_target(7), "article.header.update_design", {"x": 1}, idempotency_key="same"
    )
    assert [c.request.headers["Idempotency-Key"] for c in route.calls] == ["same", "same"]


async def test_write_without_idempotency_key_is_refused(gb):
    with pytest.raises(AppError) as exc:
        await gb.call_function(app_target(), "colors.apply_palette", {}, idempotency_key="")
    assert exc.value.code == ErrorCode.internal


@respx.mock
async def test_auth_error_does_not_leak_key(gb):
    respx.get(f"{BASE}/app").mock(
        return_value=httpx.Response(401, json={"status": "error", "error": {"code": "invalid_token"}})
    )
    with pytest.raises(AppError) as exc:
        await gb.get_app()
    assert exc.value.code == ErrorCode.auth_error
    assert KEY not in str(exc.value.to_dict())


@respx.mock
async def test_rate_limited_is_retried_then_reported(gb):
    route = respx.get(f"{BASE}/sections").mock(return_value=httpx.Response(429, headers={"Retry-After": "1"}))
    with pytest.raises(AppError) as exc:
        await gb.list_sections()
    assert exc.value.code == ErrorCode.rate_limited
    assert route.call_count == 1 + gb.cfg["max_retries"]


@respx.mock
async def test_redirect_is_not_followed(gb):
    respx.get(f"{BASE}/app").mock(
        return_value=httpx.Response(307, headers={"Location": "https://evil.example/app"})
    )
    other = respx.get("https://evil.example/app").mock(return_value=httpx.Response(200, json={}))
    with pytest.raises(AppError):
        await gb.get_app()
    assert not other.called


async def test_write_denied_for_read_only_node(gb):
    with pytest.raises(AppError) as exc:
        await gb.call_function(
            app_target(),
            "colors.apply_palette",
            {},
            idempotency_key="k",
            ctx=make_ctx("goodbarber_capabilities"),
        )
    assert exc.value.code == ErrorCode.policy_denied


def test_app_id_must_be_numeric(client):
    with pytest.raises(AppError) as exc:
        GoodBarberBuilderClient(
            client=client, settings=Settings(goodbarber_api_key=KEY, goodbarber_app_id="abc")
        )
    assert exc.value.code == ErrorCode.auth_error
