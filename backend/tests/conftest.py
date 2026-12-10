from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def _no_real_env_file(monkeypatch, tmp_path):
    """Les tests n'utilisent jamais le .env réel de la machine."""
    from app.core import config

    monkeypatch.setitem(config.Settings.model_config, "env_file", tmp_path / "absent.env")
    config.get_settings.cache_clear()
    yield
    config.get_settings.cache_clear()
