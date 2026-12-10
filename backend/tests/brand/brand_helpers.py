"""Utilitaires des tests P07 : site local (2 pages HTML/CSS de tests/brand/fixtures + images générées
par Pillow, pour ne versionner aucun binaire), servi par un serveur HTTP de test sur 127.0.0.1."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

from app.core.security import UrlSafety
from app.providers.base import ProviderCallContext

FIXTURES = Path(__file__).parent / "fixtures"
PROJECT_ID = "prj_TESTBRAND"


class LocalOnlySafety(UrlSafety):
    """Autorise le serveur de test (127.0.0.1) mais garde le blocage du reste du réseau privé."""

    def host_allowed(self, host: str) -> bool:
        return host == "127.0.0.1" or super().host_allowed(host)


def _logo(path: Path, color: tuple[int, int, int, int], size=(240, 80)) -> None:
    img = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((4, 4, size[0] - 4, size[1] - 4), radius=12, fill=color)
    draw.ellipse((16, 16, 64, 64), fill=(224, 122, 45, 255))
    img.save(path)


def _photo(path: Path, size: tuple[int, int], color: tuple[int, int, int]) -> None:
    img = Image.new("RGB", size, color)
    ImageDraw.Draw(img).rectangle((0, size[1] // 2, size[0], size[1]), fill=(40, 120, 170))
    img.save(path, quality=80)


def build_site(root: Path) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    for page in FIXTURES.glob("*.html"):
        shutil.copy(page, root / page.name)
    img = root / "img"
    img.mkdir(exist_ok=True)
    _logo(img / "logo-jardins.png", (11, 61, 92, 255))
    _logo(img / "logo-jardins-white.png", (255, 255, 255, 255))
    _logo(img / "partenaire-logo.png", (120, 30, 30, 255), size=(200, 100))
    _photo(img / "hero.jpg", (1600, 800), (240, 200, 150))
    _photo(img / "og.jpg", (1200, 630), (230, 230, 210))
    _photo(img / "chambre.jpg", (800, 600), (250, 240, 220))
    shutil.copy(img / "chambre.jpg", img / "chambre-copie.jpg")  # doublon de contenu
    Image.new("RGBA", (32, 32), (11, 61, 92, 255)).save(img / "icon-wifi.png")
    Image.new("RGBA", (32, 32), (11, 61, 92, 255)).save(root / "favicon.png")
    Image.new("RGB", (180, 180), (11, 61, 92)).save(root / "apple-touch-icon.png")
    Image.new("RGB", (512, 512), (11, 61, 92)).save(root / "icon-512.png")
    (root / "site.webmanifest").write_text(
        json.dumps({"name": "Les Jardins du Golfe", "icons": [{"src": "/icon-512.png", "sizes": "512x512"}]}),
        encoding="utf-8",
    )
    (img / "faux.png").write_bytes(b"ceci n'est pas une image")
    return root


def make_ctx(
    node: str = "brand_extraction", registry: tuple[str, ...] = ("127.0.0.1",)
) -> ProviderCallContext:
    return ProviderCallContext(run_id="run_test", node_id=node, registry_domains=frozenset(registry))
