from __future__ import annotations

import io
import json
import logging
import re

import pytest

from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.core.ids import allowed_prefixes, new_id
from app.core.logging import JsonFormatter, SecretRedactingFilter


def test_prefixes_come_from_common_schema():
    expected = {"prj", "run", "src", "doc", "chk", "fact", "asset", "cnt", "sec", "cap", "op", "val"}
    assert expected <= allowed_prefixes()


def test_new_id_matches_schema_pattern():
    value = new_id("fact")
    assert re.fullmatch(r"fact_[A-Za-z0-9_-]+", value)
    assert new_id("fact") != value


def test_new_id_rejects_unknown_prefix():
    with pytest.raises(ValueError):
        new_id("xyz")


def test_config_files_are_loaded_not_copied():
    config = get_settings().config
    assert {"limits", "tool_policies", "models", "pricing", "open_data"} <= set(config)
    assert config["limits"]["profiles"]["demo"]["discovery"]["max_queries_per_provider"]["exa"] >= 1


def test_app_error_uses_agent_result_codes():
    err = AppError(ErrorCode.ssrf_blocked, "IP privée", provider="http")
    assert err.to_dict() == {
        "code": "ssrf_blocked",
        "message": "IP privée",
        "retryable": False,
        "provider": "http",
    }


def test_secrets_are_redacted_in_logs(monkeypatch):
    monkeypatch.setenv("TAVILY_API_KEY", "tvly-SUPERSECRET123")
    get_settings.cache_clear()
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    handler.addFilter(SecretRedactingFilter())
    logger = logging.getLogger("test.redaction")
    logger.addHandler(handler)
    logger.propagate = False
    logger.warning("appel avec %s", "tvly-SUPERSECRET123", extra={"url": "https://x?key=tvly-SUPERSECRET123"})
    line = json.loads(stream.getvalue())
    assert "SUPERSECRET" not in stream.getvalue()
    assert line["msg"] == "appel avec ***"
    assert line["url"] == "https://x?key=***"
