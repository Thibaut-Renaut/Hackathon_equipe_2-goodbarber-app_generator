"""ComputedStyleSampler : agrégation des mesures en design tokens (faux renderer) puis mesure réelle dans
Chromium sur les fixtures locales (ignorée si Chromium n'est pas installé)."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
from brand_helpers import LocalOnlySafety, make_ctx

from app.contracts.schema_registry import validate
from app.core.errors import AppError, ErrorCode
from app.providers.base import RenderResult
from app.services.style_sampler import ComputedStyleSampler, SamplePage, corner_style

# --- faux renderer ------------------------------------------------------------------------------------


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


def brand_design_with(tokens: dict) -> dict:
    from app.core.config import get_settings

    example = json.loads(
        (get_settings().schemas_dir / "examples" / "valid" / "brand-design.json").read_text(encoding="utf-8")
    )
    example["design_tokens"] = tokens
    return example


async def test_tokens_from_measures_are_sourced_and_schema_valid(paths, settings):
    sampler = ComputedStyleSampler(FakeRenderer(), paths=paths, settings=settings)
    sample = await sampler.sample([SamplePage(f"{SITE}/", "doc_HOME")], make_ctx())
    result = sampler.derive_design_tokens(sample, font_asset_ids={f"{SITE}/fonts/lato.woff2": "asset_LATO"})
    tokens = result.design_tokens

    colors = {t["token"]: t for t in tokens["colors"]}
    assert colors["color.background"]["value"] == "#fdf8f2"
    assert colors["color.text"]["value"] == "#222222"
    assert colors["color.header_bg"]["value"] == "#0b3d5c"
    assert colors["color.header_text"]["value"] == "#ffffff"
    assert colors["color.button_bg"]["value"] == "#e07a2d"
    assert colors["color.button_bg.hover"]["value"] == "#c4621a"
    assert colors["color.button_bg.hover"]["observed_on"] == [".btn:hover"]
    assert "color.link" not in colors  # lien transparent : ignoré, pas inventé
    unassigned = [t for t in tokens["colors"] if t["role"] == "unknown"]
    assert [t["value"] for t in unassigned] == ["#ff6b7a"]  # h2 #0c3e5d fusionné avec #0b3d5c (rôle)
    assert all(
        t["observation_type"] == "browser_computed" and t["source_refs"] == ["doc_HOME"]
        for t in colors.values()
    )
    assert result.unparsed_values >= 1

    typo = {t["role"]: t for t in tokens["typography"]}
    assert typo["heading"]["font_family"] == "Playfair Display"
    assert typo["heading"]["font_source"] == "google_fonts"
    assert typo["heading"]["size"] == "26px"  # taille mesurée en mobile
    assert typo["body"]["font_family"] == "Lato" and typo["body"]["font_source"] == "self_hosted"
    assert typo["body"]["font_asset_ref"] == "asset_LATO"
    assert typo["button"]["font_family"] == "Arial" and typo["button"]["font_source"] == "system"
    assert {f["url"] for f in result.font_files} == {
        "https://fonts.gstatic.com/s/playfair/v1/x.woff2",
        f"{SITE}/fonts/lato.woff2",
    }

    assert {t["token"]: t["value"] for t in tokens["radii"]} == {
        "radius.button": "24px",
        "radius.card": "12px",
    }
    assert [t["token"] for t in tokens["shadows"]] == ["shadow.card"]
    assert {t["token"]: t["value"] for t in tokens["spacing"]}["spacing.button"] == "12px 20px"
    assert [t["value"] for t in tokens["breakpoints"]] == ["(max-width: 768px)", "(min-width: 1024px)"]
    assert all(t["observation_type"] == "css_declared" for t in tokens["breakpoints"])
    assert result.corner_style == "pill"
    assert result.missing_items == []

    assert validate("brand-design", brand_design_with(tokens)) == []


async def test_failures_are_reported_pages_are_capped_and_raw_measures_saved(paths, settings):
    renderer = FakeRenderer(failing={f"{SITE}/404"})
    sampler = ComputedStyleSampler(renderer, paths=paths, settings=settings)  # profil demo : 3 pages
    pages = [SamplePage(f"{SITE}/404", "doc_A")] + [SamplePage(f"{SITE}/p{i}", f"doc_P{i}") for i in range(4)]
    sample = await sampler.sample(pages, make_ctx())

    assert {url for url, _ in renderer.calls} == {f"{SITE}/404", f"{SITE}/p0", f"{SITE}/p1"}
    assert [(e["code"], e["document_id"]) for e in sample.errors] == [("not_found", "doc_A")] * 2
    assert sample.pages_sampled == 2 and set(sample.raw_paths) == {"doc_P0", "doc_P1"}
    raw = json.loads((paths.root / sample.raw_paths["doc_P0"]).read_text(encoding="utf-8"))
    assert {m["viewport"] for m in raw["measures"]} == {"mobile", "desktop"}


async def test_missing_elements_are_listed_not_invented(paths, settings):
    class Bare(FakeRenderer):
        async def render(self, url, **kwargs):
            result = await super().render(url, **kwargs)
            result.computed_styles = {"p": entry({"color": "rgb(34, 34, 34)", "font-family": "Lato"})}
            result.probes = {}
            return result

    sampler = ComputedStyleSampler(Bare(), paths=paths, settings=settings)
    result = sampler.derive_design_tokens(await sampler.sample([SamplePage(f"{SITE}/", "doc_X")], make_ctx()))
    missing = " | ".join(result.missing_items)
    for item in ("background", "header_bg", "button_bg", "police « heading »", "hover/focus", "breakpoints"):
        assert item in missing
    assert result.corner_style == "unknown"


def test_no_page_measured_gives_empty_tokens(paths, settings):
    from app.services.style_sampler import StyleSample

    sampler = ComputedStyleSampler(FakeRenderer(), paths=paths, settings=settings)
    result = sampler.derive_design_tokens(StyleSample(measures=[], errors=[], raw_paths={}))
    assert result.design_tokens == {"colors": [], "typography": []}
    assert result.missing_items == ["aucune page mesurée"]


@pytest.mark.parametrize(
    ("radius", "style"),
    [
        ("0px", "square"),
        ("4px", "slightly_rounded"),
        ("12px", "rounded"),
        ("24px", "pill"),
        ("9999px", "pill"),
        ("50%", "pill"),
        ("10%", "rounded"),
        (None, "unknown"),
        ("auto", "unknown"),
    ],
)
def test_corner_style(radius, style, settings):
    assert corner_style(radius, settings.config["brand"]["corner_style"]) == style


# --- Chromium réel ------------------------------------------------------------------------------------


def _chromium_available() -> bool:
    try:
        from playwright.sync_api import sync_playwright

        with sync_playwright() as p:
            return Path(p.chromium.executable_path).exists()
    except Exception:
        return False


chromium = pytest.mark.skipif(not _chromium_available(), reason="Chromium Playwright non installé")


@chromium
async def test_real_page_hotel(local_site, paths, settings):
    from app.providers.browser import PlaywrightRenderer

    async with PlaywrightRenderer(
        url_safety=LocalOnlySafety(), output_dir=paths.shots, settings=settings
    ) as r:
        sampler = ComputedStyleSampler(r, paths=paths, settings=settings)
        sample = await sampler.sample([SamplePage(f"{local_site}/hotel.html", "doc_HOTEL")], make_ctx())
    assert sample.errors == []
    result = sampler.derive_design_tokens(sample)
    colors = {t["token"]: t["value"] for t in result.design_tokens["colors"]}

    assert colors["color.background"] == "#fdf8f2"
    assert colors["color.text"] == "#222222"
    assert colors["color.header_bg"] == "#0b3d5c"
    assert colors["color.button_bg"] == "#e07a2d"
    assert colors["color.button_bg.hover"] == "#c4621a"  # état hover réellement forcé et remesuré
    assert colors["color.footer_bg"] == "#1f2a30"
    assert "#ff00ff" not in colors.values()  # bandeau cookies masqué + élément display:none
    typo = {t["role"]: t for t in result.design_tokens["typography"]}
    assert typo["heading"]["font_family"] == "Arial" and typo["heading"]["font_source"] == "system"
    assert typo["body"]["font_family"] == "Georgia"
    assert typo["navigation"]["text_transform"] == "uppercase"
    radii = {t["token"]: t["value"] for t in result.design_tokens["radii"]}
    assert radii["radius.button"] == "24px" and radii["radius.card"] == "12px"
    assert [t["token"] for t in result.design_tokens["shadows"]] == ["shadow.card"]
    assert [t["value"] for t in result.design_tokens["breakpoints"]] == [
        "(max-width: 768px)",
        "(min-width: 1024px)",
    ]
    assert result.corner_style == "pill"
    assert sample.pages_sampled == 1 and len(sample.screenshot_paths["doc_HOTEL"]) == 4  # 2 viewports x 2
    assert (paths.root / sample.raw_paths["doc_HOTEL"]).exists()
    assert validate("brand-design", brand_design_with(result.design_tokens)) == []


@chromium
async def test_real_page_association_with_modern_color_syntax(local_site, paths, settings):
    from app.providers.browser import PlaywrightRenderer

    async with PlaywrightRenderer(
        url_safety=LocalOnlySafety(), output_dir=paths.shots, settings=settings
    ) as r:
        sampler = ComputedStyleSampler(r, paths=paths, settings=settings)
        sample = await sampler.sample([SamplePage(f"{local_site}/association.html", "doc_ASSO")], make_ctx())
    result = sampler.derive_design_tokens(sample)
    colors = {t["token"]: t["value"] for t in result.design_tokens["colors"]}
    assert colors["color.header_bg"] == "#2e7d32"  # header repéré par role="banner" / classe
    assert colors["color.button_bg"] == "#f9a825"
    assert colors["color.text"].startswith("#2")  # oklch(0.3 0.02 150) converti : gris-vert très sombre
    assert result.corner_style == "slightly_rounded"


@chromium
async def test_real_render_outside_registry_is_refused(local_site, paths, settings):
    from app.providers.browser import PlaywrightRenderer

    async with PlaywrightRenderer(
        url_safety=LocalOnlySafety(), output_dir=paths.shots, settings=settings
    ) as r:
        sampler = ComputedStyleSampler(r, paths=paths, settings=settings)
        sample = await sampler.sample(
            [SamplePage(f"{local_site}/hotel.html", "doc_HOTEL")], make_ctx(registry=("autre-site.example",))
        )
    assert sample.measures == [] and {e["code"] for e in sample.errors} == {"policy_denied"}
