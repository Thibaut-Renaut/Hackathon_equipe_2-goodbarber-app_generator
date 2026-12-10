from __future__ import annotations

import httpx
import pytest
from provider_helpers import FAKE_KEYS

from app.core.config import Settings
from app.core.policy import PolicyGuard


@pytest.fixture
def settings() -> Settings:
    return Settings(**FAKE_KEYS)


@pytest.fixture
def settings_without_keys() -> Settings:
    return Settings()


@pytest.fixture
def guard() -> PolicyGuard:
    return PolicyGuard()


@pytest.fixture
async def client():
    async with httpx.AsyncClient() as c:
        yield c


@pytest.fixture(autouse=True)
def _no_backoff_sleep(monkeypatch):
    async def instant(_delay):
        return None

    monkeypatch.setattr("app.core.http.asyncio.sleep", instant)
