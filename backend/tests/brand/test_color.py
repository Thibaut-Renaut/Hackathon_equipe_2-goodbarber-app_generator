"""color.py : lecture des couleurs calculées, contraste WCAG (valeurs de référence), CIEDE2000 (jeu de test
de Sharma et al. 2005), regroupement pondéré."""

from __future__ import annotations

import pytest

from app.services.color import (
    RGBA,
    cluster_colors,
    contrast_check,
    contrast_ratio,
    delta_e,
    delta_e_2000,
    parse_css_color,
    passes_aa,
)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("rgb(11, 61, 92)", RGBA(11, 61, 92, 1.0)),
        ("rgba(0, 0, 0, 0.15)", RGBA(0, 0, 0, 0.15)),
        ("rgb(0 128 255 / 50%)", RGBA(0, 128, 255, 0.5)),
        ("#abc", RGBA(170, 187, 204, 1.0)),
        ("#0B3D5C", RGBA(11, 61, 92, 1.0)),
        ("transparent", RGBA(0, 0, 0, 0.0)),
        ("color(srgb 1 0 0)", RGBA(255, 0, 0, 1.0)),
        ("oklch(0.627955 0.257683 29.2339)", RGBA(255, 0, 0, 1.0)),  # rouge sRGB pur
        ("oklab(1 0 0)", RGBA(255, 255, 255, 1.0)),
    ],
)
def test_parse_css_color(value, expected):
    assert parse_css_color(value) == expected


@pytest.mark.parametrize(
    "value", [None, "", "none", "lab(50% 20 30)", "linear-gradient(red, blue)", "rgb(1,2)"]
)
def test_unreadable_values_are_not_invented(value):
    assert parse_css_color(value) is None


def test_hex_output_keeps_alpha_only_when_translucent():
    assert RGBA(11, 61, 92).hex == "#0b3d5c"
    assert RGBA(0, 0, 0, 0.5).hex == "#00000080"


@pytest.mark.parametrize(
    ("fg", "bg", "ratio", "aa"),
    [
        ("#000000", "#ffffff", 21.0, True),
        ("#ffffff", "#ffffff", 1.0, False),
        ("#767676", "#ffffff", 4.54, True),  # gris de référence le plus clair conforme AA sur blanc
        ("#777777", "#ffffff", 4.47, False),
        ("#ffffff", "#e07a2d", 3.0, False),  # L = 0,2994 -> 1,05 / 0,3494 ; AA « grand texte » seulement
    ],
)
def test_contrast_reference_values(fg, bg, ratio, aa):
    check = contrast_check(fg, bg)
    assert check["ratio"] == ratio
    assert check["passes_aa"] is aa


def test_large_text_threshold_and_translucent_foreground():
    assert passes_aa(3.2, large_text=True) and not passes_aa(3.2)
    # texte noir à 50 % sur blanc = gris #808080
    assert contrast_ratio(RGBA(0, 0, 0, 0.5), RGBA(255, 255, 255)) == pytest.approx(
        contrast_ratio("#808080", "#ffffff"), abs=0.01
    )


# Paires du jeu de test officiel CIEDE2000 (Sharma, Wu, Dalal 2005, tableau 1)
@pytest.mark.parametrize(
    ("lab1", "lab2", "expected"),
    [
        ((50.0, 2.6772, -79.7751), (50.0, 0.0, -82.7485), 2.0425),
        ((50.0, 3.1571, -77.2803), (50.0, 0.0, -82.7485), 2.8615),
        ((50.0, 2.8361, -74.0200), (50.0, 0.0, -82.7485), 3.4412),
        ((50.0, 0.0, 0.0), (50.0, -1.0, 2.0), 2.3669),
        ((50.0, 2.5, 0.0), (73.0, 25.0, -18.0), 27.1492),
        ((60.2574, -34.0099, 36.2677), (60.4626, -34.1751, 39.4387), 1.2644),
        ((22.7233, 20.0904, -46.6940), (23.0331, 14.9730, -42.5619), 2.0373),
    ],
)
def test_ciede2000_reference_pairs(lab1, lab2, expected):
    assert delta_e_2000(lab1, lab2) == pytest.approx(expected, abs=1e-4)
    assert delta_e_2000(lab2, lab1) == pytest.approx(expected, abs=1e-4)


def test_clustering_merges_near_shades_and_keeps_most_visible_as_representative():
    clusters = cluster_colors(
        [("#0b3d5c", 5000), ("#0c3e5d", 800), ("#e07a2d", 3000), ("#0B3D5C", 1000)], threshold=6.0
    )
    assert [c.representative for c in clusters] == ["#0b3d5c", "#e07a2d"]
    assert clusters[0].weight == 6800 and set(clusters[0].members) == {"#0b3d5c", "#0c3e5d"}
    assert delta_e("#0b3d5c", "#0c3e5d") < 6.0 < delta_e("#0b3d5c", "#e07a2d")
