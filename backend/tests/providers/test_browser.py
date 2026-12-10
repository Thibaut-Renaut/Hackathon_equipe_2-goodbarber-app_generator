"""Playwright sur une page locale : styles calculés, polices, captures, blocage des requêtes internes.

Nécessite Chromium (`uv run playwright install chromium`) ; sinon le test est ignoré.
"""

from __future__ import annotations

import functools
import http.server
import threading
from pathlib import Path

import pytest
from provider_helpers import FIXTURES, make_ctx

from app.core.security import UrlSafety
from app.providers.browser import PlaywrightRenderer


class LocalOnlySafety(UrlSafety):
    """Autorise le serveur de test local (127.0.0.1) mais garde le blocage du reste du réseau privé."""

    def host_allowed(self, host: str) -> bool:
        return host in ("127.0.0.1", "localhost") or super().host_allowed(host)


@pytest.fixture(scope="module")
def local_site():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(FIXTURES))
    handler.log_message = lambda *a, **k: None
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


def _chromium_available() -> bool:
    try:
        from playwright.sync_api import sync_playwright

        with sync_playwright() as p:
            return Path(p.chromium.executable_path).exists()
    except Exception:
        return False


pytestmark = pytest.mark.skipif(not _chromium_available(), reason="Chromium Playwright non installé")


async def test_render_measures_computed_styles_and_blocks_private_requests(local_site, tmp_path):
    ctx = make_ctx("brand_extraction", registry=("127.0.0.1",))
    async with PlaywrightRenderer(url_safety=LocalOnlySafety(), output_dir=tmp_path) as renderer:
        result = await renderer.render(f"{local_site}/brand_page.html", ctx=ctx, viewport="mobile")

    styles = result.computed_styles
    assert styles["header"]["values"]["background-color"] == "rgb(11, 61, 92)"  # #0b3d5c
    assert styles["h1"]["values"]["color"] == "rgb(11, 61, 92)"
    assert "Arial" in styles["h1"]["values"]["font-family"]
    assert styles[".btn"]["values"]["background-color"] == "rgb(224, 122, 45)"  # #e07a2d
    assert styles[".btn"]["values"]["border-radius"] == "24px"
    assert styles["body"]["values"]["background-color"] == "rgb(253, 248, 242)"
    # l'élément display:none n'est pas compté : sa couleur magenta n'apparaît pas
    assert "rgb(255, 0, 255)" not in styles["p"]["variants"]["color"]
    assert any("10.0.0.1" in u for u in result.blocked_requests)
    assert len(result.screenshot_paths) == 2 and all(
        Path(p).stat().st_size > 0 for p in result.screenshot_paths
    )
    assert result.viewport == "mobile" and "<h1>Bienvenue" in result.html


async def test_consent_banner_hidden_without_click_and_excluded_from_styles(local_site, tmp_path):
    ctx = make_ctx("brand_extraction", registry=("127.0.0.1",))
    async with PlaywrightRenderer(url_safety=LocalOnlySafety(), output_dir=tmp_path) as renderer:
        result = await renderer.render(f"{local_site}/brand_page.html", ctx=ctx, viewport="desktop")
    assert "#CybotCookiebotDialog" in result.hidden_overlays
    assert "rgb(255, 0, 255)" not in result.computed_styles.get("button", {}).get("variants", {}).get(
        "background-color", {}
    )
    # couleur d'accent dans le titre captée par le sélecteur « h1 * »
    assert result.computed_styles["h1 *"]["values"]["color"] == "rgb(255, 107, 122)"
