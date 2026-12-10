"""Secours charte : format `branding` de Firecrawl quand le rendu local est refusé (403)."""

from app.services.brand_minimal import contrast_ratio, styles_from_branding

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
