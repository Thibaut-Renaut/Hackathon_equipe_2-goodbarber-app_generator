"""Secours charte : format `branding` de Firecrawl quand le rendu local est refusé (403)."""

from types import SimpleNamespace

from app.providers.base import ProviderCallContext
from app.services.brand_minimal import contrast_ratio, extract_brand_minimal, styles_from_branding
from app.storage.files import ProjectPaths

CORSICA_LIKE = {
    "colors": {
        "primary": "#FFED00",
        "accent": "#FFED00",
        "background": "#FFFFFF",
        "textPrimary": "#FFFFFF",
        "link": "#252B6A",
    },
    "fonts": [{"family": "Montserrat", "role": "body"}],
    "typography": {"fontFamilies": {"primary": "Montserrat", "heading": "Montserrat"}},
    "components": {
        "input": {"textColor": "#252B6A"},
        "buttonPrimary": {"background": "#FFED00", "textColor": "#252B6A"},
    },
}


def test_branding_maps_to_styles_and_rejects_invisible_text():
    styles = styles_from_branding(CORSICA_LIKE)
    assert styles["header"]["values"] == {"background-color": "#FFED00", "color": "#252B6A"}
    assert styles["button"]["values"]["background-color"] == "#FFED00"
    body = styles["body"]["values"]
    assert body["color"] == "#252B6A" and contrast_ratio(body["color"], body["background-color"]) >= 4.5
    assert body["font-family"] == "Montserrat" and styles["h1"]["values"]["font-family"] == "Montserrat"


def test_empty_branding_gives_empty_styles():
    styles = styles_from_branding({})
    assert all(entry["values"] == {} for entry in styles.values())


class PlainRenderer:  # rendu local réussi mais sans couleur d'en-tête ni de bouton (site « blanc »)
    async def render(self, url, *, ctx, viewport, screenshot):
        styles = {
            "body": {"count": 1, "values": {"background-color": "rgb(254, 254, 254)", "color": "#1E272E"}}
        }
        return SimpleNamespace(
            computed_styles=styles, screenshot_paths=[], final_url=url, loaded_fonts=[], hidden_overlays=0
        )


async def _brand(tmp_path, branding):
    paths = ProjectPaths("prj_01TESTBRAND00000000000000", root=tmp_path).ensure()
    doc = {"document_id": "doc_01TESTBRAND00000000000000", "url": "https://exemple.fr/", "final_url": None}
    return await extract_brand_minimal(
        project_id="prj_01TESTBRAND00000000000000",
        version=1,
        home_document=doc,
        assets=[],
        renderer=PlainRenderer(),
        ctx=ProviderCallContext(run_id="run_t", node_id="brand_extraction"),
        paths=paths,
        branding=branding,
    )


async def test_branding_used_when_local_render_has_no_brand_color(tmp_path):
    async def branding(url):
        return CORSICA_LIKE

    outcome = await _brand(tmp_path, branding)
    assert outcome.brand["mobile_theme"]["colors"]["primary"]["value"] == "#FFED00"
    assert outcome.brand["mobile_theme"]["colors"]["primary"]["origin"] == "observed"


async def test_empty_branding_keeps_local_measure(tmp_path):
    async def branding(url):
        return {}

    outcome = await _brand(tmp_path, branding)
    assert outcome.brand["mobile_theme"]["colors"]["background"]["value"] == "#FEFEFE"
