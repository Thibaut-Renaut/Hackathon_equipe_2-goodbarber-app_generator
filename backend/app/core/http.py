"""Appels HTTP JSON vers les API externes : timeout explicite, retries bornés, erreurs normalisées.

Retries (max config/providers.json http.max_retries) UNIQUEMENT sur : timeout, 429, 5xx, erreur réseau.
Les messages d'erreur ne contiennent jamais d'en-têtes (donc jamais de clé).
"""

from __future__ import annotations

import asyncio
import logging
import random
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode

log = logging.getLogger(__name__)


def _http_settings() -> dict[str, Any]:
    return get_settings().config["providers"]["http"]


def _error_for_status(status: int, provider: str, body: str) -> AppError:
    detail = body[:300].replace("\n", " ")
    if status in (401, 403):
        return AppError(
            ErrorCode.auth_error,
            f"{provider} : HTTP {status} (clé invalide ou droits) {detail}",
            False,
            provider,
        )
    if status == 402:
        return AppError(
            ErrorCode.quota_exceeded, f"{provider} : HTTP 402 (crédits épuisés) {detail}", False, provider
        )
    if status == 404:
        return AppError(ErrorCode.not_found, f"{provider} : HTTP 404 {detail}", False, provider)
    if status == 429:
        return AppError(ErrorCode.rate_limited, f"{provider} : HTTP 429 {detail}", True, provider)
    if status >= 500:
        return AppError(ErrorCode.provider_error, f"{provider} : HTTP {status} {detail}", True, provider)
    return AppError(ErrorCode.provider_error, f"{provider} : HTTP {status} {detail}", False, provider)


def _retry_delay(attempt: int, response: httpx.Response | None) -> float:
    settings = _http_settings()
    limited = response is not None and response.status_code == 429
    cap = settings.get("rate_limit_backoff_max_seconds", 60) if limited else settings["backoff_max_seconds"]
    if response is not None and (retry_after := response.headers.get("retry-after")):
        try:
            return min(float(retry_after), cap)
        except ValueError:
            pass
    if limited:  # quota par minute (ex. Firecrawl) : attendre que la fenêtre se libère, pas 1 s
        return min(settings.get("rate_limit_backoff_seconds", 20) * (attempt + 1), cap)
    base = settings["backoff_base_seconds"] * (2**attempt)
    return min(base + random.uniform(0, base / 2), settings["backoff_max_seconds"])


def require_key(value: Any, provider: str, env_name: str) -> str:
    secret = value.get_secret_value() if value is not None and hasattr(value, "get_secret_value") else value
    if not secret:
        raise AppError(
            ErrorCode.auth_error, f"{provider} : clé absente ({env_name} dans .env)", False, provider
        )
    return secret


async def request_json(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    *,
    provider: str,
    timeout: float,
    headers: dict[str, str] | None = None,
    json: Any = None,
    params: dict[str, Any] | None = None,
    max_retries: int | None = None,
) -> Any:
    retries = _http_settings()["max_retries"] if max_retries is None else max_retries
    all_headers = {"User-Agent": _http_settings()["user_agent"], **(headers or {})}
    last_error: AppError | None = None
    for attempt in range(retries + 1):
        response: httpx.Response | None = None
        try:
            response = await client.request(
                method, url, headers=all_headers, json=json, params=params, timeout=timeout
            )
        except httpx.TimeoutException:
            last_error = AppError(
                ErrorCode.timeout, f"{provider} : délai dépassé ({timeout}s)", True, provider
            )
        except httpx.TransportError as exc:
            last_error = AppError(
                ErrorCode.provider_error, f"{provider} : erreur réseau ({type(exc).__name__})", True, provider
            )
        else:
            if response.status_code < 400:
                try:
                    return response.json()
                except ValueError as exc:
                    raise AppError(
                        ErrorCode.provider_error, f"{provider} : réponse non JSON", False, provider
                    ) from exc
            last_error = _error_for_status(response.status_code, provider, response.text)
        if not last_error.retryable or attempt == retries:
            break
        delay = _retry_delay(attempt, response)
        log.warning(
            "Nouvel essai après erreur transitoire",
            extra={
                "provider": provider,
                "code": last_error.code.value,
                "attempt": attempt + 1,
                "delay_s": delay,
            },
        )
        await asyncio.sleep(delay)
    assert last_error is not None
    raise last_error
