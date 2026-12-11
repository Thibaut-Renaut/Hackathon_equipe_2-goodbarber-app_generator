"""ADR-083 — couleurs du thème d'après la part d'écran, garde-fou de lisibilité et filtre des publicités."""

from pathlib import Path

from PIL import Image, ImageDraw

from app.core.config import get_settings
from app.services.color_coverage import apply_coverage, measure
from app.services.sync_planner import _contrast, _guard_colors, _sponsored


def _shot(tmp_path: Path) -> Path:
    """Page blanche, bandeau et pastilles rouges (~8 %), un petit bouton jaune (~1 %)."""
    img = Image.new("RGB", (400, 800), "#FFFFFF")
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, 400, 50), fill="#E2001A")
    for x in (40, 160, 280):
        draw.ellipse((x, 100, x + 60, 160), fill="#E2001A")
    draw.rectangle((150, 700, 210, 750), fill="#FFCD1D")
    draw.rectangle((20, 300, 380, 320), fill="#232324")
    path = tmp_path / "home_mobile_fold.png"
    img.save(path)
    return path


def _color(value: str) -> dict:
    return {"value": value, "origin": "observed", "based_on_token": None, "reason": None}


def test_coverage_fixes_background_and_primary(tmp_path: Path) -> None:
    rules = get_settings().config["design_rules"]["color_coverage"]
    colors = {
        "primary": _color("#FFCD1D"),
        "accent": _color("#E2001A"),
        "background": _color("#D1D1D1"),
        "text": _color("#232324"),
    }
    fixes = apply_coverage(colors, measure([_shot(tmp_path)]), rules)
    assert colors["background"]["value"] == "#FFFFFF"
    assert colors["primary"]["value"] == "#E2001A"
    assert colors["accent"]["value"] == "#FFCD1D"  # l'ancienne principale reste en accent
    assert colors["primary"]["origin"] == "adapted" and colors["primary"]["reason"]
    assert len(fixes) == 2


def test_coverage_keeps_a_primary_that_is_visible(tmp_path: Path) -> None:
    rules = get_settings().config["design_rules"]["color_coverage"]
    colors = {"primary": _color("#E2001A"), "background": _color("#FFFFFF"), "text": _color("#232324")}
    assert apply_coverage(colors, measure([_shot(tmp_path)]), rules) == []
    assert colors["primary"]["value"] == "#E2001A"


def test_guard_makes_every_text_readable() -> None:
    rules = get_settings().config["design_rules"]["color_guard"]
    colors, notes = _guard_colors(
        {"primary": "#E2001A", "background": "#D1D1D1", "text": "#232324", "text_on_primary": "#232324"},
        rules,
    )
    assert colors["background"] == "#FFFFFF"
    assert _contrast(colors["text_on_primary"], colors["primary"]) >= rules["text_min_contrast"]
    assert notes


def test_sponsored_contents_are_detected() -> None:
    markers = get_settings().config["crawl"]["sponsored_markers"]["markers"]
    assert _sponsored({"title": "Noël : 3 soins offerts", "summary": "Le Guide SHOPPING présente…"}, markers)
    assert _sponsored(
        {"title": "Lit coffre", "links": [{"url": "https://x.fr/article/guide-shopping/1"}]}, markers
    )
    assert not _sponsored({"title": "Élections à la Collectivité de Corse", "body": "Résultats"}, markers)
