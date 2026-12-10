"""Fixtures P07 : site local servi sur 127.0.0.1 (voir brand_helpers.build_site)."""

from __future__ import annotations

import functools
import http.server
import threading

import pytest
from brand_helpers import PROJECT_ID, build_site

from app.core.config import Settings
from app.storage.files import ProjectPaths


@pytest.fixture(scope="session")
def local_site(tmp_path_factory):
    root = build_site(tmp_path_factory.mktemp("site"))

    class Handler(http.server.SimpleHTTPRequestHandler):
        extensions_map = {
            **http.server.SimpleHTTPRequestHandler.extensions_map,
            ".webmanifest": "application/manifest+json",
        }

        def log_message(self, *args, **kwargs):
            return None

    handler = functools.partial(Handler, directory=str(root))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(data_dir=tmp_path / "data")


@pytest.fixture
def paths(settings) -> ProjectPaths:
    return ProjectPaths(PROJECT_ID, root=settings.data_dir).ensure()


@pytest.fixture(autouse=True)
def _no_backoff(monkeypatch):
    monkeypatch.setattr("app.services.assets._retry_delay", lambda *_a, **_k: 0)
