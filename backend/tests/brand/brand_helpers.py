"""Utilitaires des tests P07 : site local (2 pages HTML/CSS de tests/brand/fixtures + images générées
par Pillow, pour ne versionner aucun binaire), servi par un serveur HTTP de test sur 127.0.0.1."""

from __future__ import annotations

import copy
import json
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

from app.core.errors import AppError, ErrorCode
from app.core.security import UrlSafety
from app.providers.base import ProviderCallContext, RenderResult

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


# --- faux renderer (mesures synthétiques connues) -------------------------------------------


def entry(values: dict[str, str], area: int = 10_000, count: int = 1, extra: dict | None = None) -> dict:
    variants = {prop: {value: area} for prop, value in values.items()}
    for prop, more in (extra or {}).items():
        variants.setdefault(prop, {}).update(more)
    return {"count": count, "area": area, "values": values, "variants": variants}


SITE = "https://www.jardins-du-golfe.example"

STYLES = {
    "body": entry(
        {
            "background-color": "rgb(253, 248, 242)",
            "color": "rgb(34, 34, 34)",
            "font-family": "Lato, sans-serif",
        },
        area=300_000,
    ),
    "header": entry({"background-color": "rgb(11, 61, 92)", "color": "rgb(255, 255, 255)"}, area=40_000),
    "nav a": entry({"color": "rgb(255, 255, 255)", "font-family": "Lato, sans-serif"}, area=2_000, count=4),
    "h1": entry(
        {
            "color": "rgb(11, 61, 92)",
            "font-family": '"Playfair Display", serif',
            "font-size": "32px",
            "font-weight": "700",
        },
        area=12_000,
    ),
    # nuance quasi identique (ΔE < seuil) d'une couleur déjà couverte par un rôle : pas de token en double
    "h2": entry({"color": "rgb(12, 62, 93)", "font-family": '"Playfair Display", serif'}, area=6_000),
    # accent visible dans un titre : token « unknown » (rôle laissé à l'agent brand)
    "h1 *": entry({"color": "rgb(255, 107, 122)"}, area=3_000),
    "p": entry(
        {"color": "rgb(34, 34, 34)", "font-family": "Lato, sans-serif", "line-height": "24px"},
        area=80_000,
        extra={"color": {"lab(50% 20 30)": 50}},  # valeur illisible : comptée, jamais convertie
    ),
    ".btn": entry(
        {
            "background-color": "rgb(224, 122, 45)",
            "color": "rgb(255, 255, 255)",
            "font-family": "Arial, sans-serif",
            "border-radius": "24px",
            "box-shadow": "none",
            "padding-top": "12px",
            "padding-right": "20px",
            "padding-bottom": "12px",
            "padding-left": "20px",
        },
        area=5_000,
    ),
    "a": entry({"color": "rgba(0, 0, 0, 0)"}, area=4_000),  # transparent : ignoré
    "[class*='card']": entry(
        {
            "background-color": "rgb(255, 255, 255)",
            "border-radius": "12px",
            "box-shadow": "rgba(0, 0, 0, 0.15) 0px 2px 8px 0px",
        },
        area=20_000,
    ),
}

STATES = [
    {
        "selector": ".btn",
        "index": 0,
        "base": {"background-color": "rgb(224, 122, 45)", "color": "rgb(255, 255, 255)"},
        "hover": {"background-color": "rgb(196, 98, 26)", "color": "rgb(255, 255, 255)"},
        "focus": {"background-color": "rgb(224, 122, 45)", "color": "rgb(255, 255, 255)"},
        "hover_changed": ["background-color"],
        "focus_changed": [],
    }
]

CSSOM = {
    "media": {
        "(min-width: 1024px)": 3,
        "(max-width: 768px)": 5,
        "print": 1,
        "(prefers-color-scheme: dark)": 1,
    },
    "font_faces": [
        {
            "family": "Playfair Display",
            "src": 'url("https://fonts.gstatic.com/s/playfair/v1/x.woff2") format("woff2")',
            "base": "https://fonts.googleapis.com/css2?family=Playfair+Display",
        },
        {"family": "Lato", "src": "url(/fonts/lato.woff2)", "base": f"{SITE}/css/site.css"},
    ],
    "sheets": 3,
    "unreadable_sheets": 0,
    "stylesheet_links": [f"{SITE}/css/site.css"],
}

FONTS = [
    {"family": "Playfair Display", "weight": "700", "style": "normal"},
    {"family": "Lato", "weight": "400", "style": "normal"},
]


class FakeRenderer:
    def __init__(self, failing: set[str] = frozenset()):
        self.failing = failing
        self.calls: list[tuple[str, str]] = []

    async def render(
        self, url, *, ctx, viewport="mobile", screenshot=True, computed_styles=None, probes=None
    ):
        self.calls.append((url, viewport))
        if url in self.failing:
            raise AppError(ErrorCode.not_found, f"HTTP 404 sur {url}", False, "playwright")
        styles = copy.deepcopy(STYLES)
        if viewport == "mobile":
            styles["h1"]["values"]["font-size"] = "26px"
        return RenderResult(
            url=url,
            final_url=url,
            viewport=viewport,
            html="<html></html>",
            screenshot_paths=[f"/shots/{viewport}.png"],
            computed_styles=styles,
            loaded_fonts=FONTS,
            blocked_requests=[],
            duration_ms=5,
            probes={"states": STATES, "cssom": CSSOM} if probes else {},
        )
