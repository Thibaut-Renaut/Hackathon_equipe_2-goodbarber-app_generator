"""ADR-083 — part de l'écran occupée par chaque couleur sur les captures du site (pixels comptés).

Une couleur mesurée en CSS (bouton « S'abonner » jaune, fond gris d'un composant) ne dit pas si elle compte
dans l'identité : la surface qu'elle occupe à l'écran, si. Ce service compte les pixels des captures
(écran visible et page entière), regroupe les teintes proches et corrige ensuite le thème mobile :
- fond = couleur claire ou sombre qui domine l'écran ;
- couleur principale = couleur vive la plus présente, si celle choisie n'occupe presque rien.
Seuils : config/design_rules.json `color_coverage`. Chaque correction est tracée (`reason`), jamais
silencieuse ; les tokens observés de la charte ne sont pas modifiés.
"""

from __future__ import annotations

import colorsys
from collections import Counter
from pathlib import Path
from typing import Any

from PIL import Image

_SIDE = 160  # largeur de réduction : assez pour les logos et pastilles, rapide


def _hex(rgb: tuple[float, float, float]) -> str:
    return "#" + "".join(f"{round(c):02X}" for c in rgb)


def _rgb(hex_color: str) -> tuple[int, int, int]:
    return tuple(int(hex_color[i : i + 2], 16) for i in (1, 3, 5))  # type: ignore[return-value]


def _distance(a: str, b: str) -> float:
    return sum((x - y) ** 2 for x, y in zip(_rgb(a), _rgb(b), strict=True)) ** 0.5


def luminance(hex_color: str) -> float:
    r, g, b = (c / 255 for c in _rgb(hex_color))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def saturation(hex_color: str) -> float:
    r, g, b = (c / 255 for c in _rgb(hex_color))
    return colorsys.rgb_to_hls(r, g, b)[2]


def measure(paths: list[str | Path], step: int = 24) -> list[dict[str, Any]]:
    """Couleurs par part d'écran décroissante : [{"hex", "percent"}], teintes regroupées par pas de `step`."""
    totals: Counter[tuple[int, int, int]] = Counter()
    sums: dict[tuple[int, int, int], list[int]] = {}
    count = 0
    for path in paths:
        try:
            with Image.open(path) as img:
                rgb = img.convert("RGB")
                height = max(1, round(rgb.height * _SIDE / rgb.width))
                small = rgb.resize((_SIDE, height), Image.Resampling.NEAREST)
        except (OSError, ValueError):
            continue
        for pixel in small.getdata():
            key = (pixel[0] // step, pixel[1] // step, pixel[2] // step)
            totals[key] += 1
            acc = sums.setdefault(key, [0, 0, 0])
            acc[0] += pixel[0]
            acc[1] += pixel[1]
            acc[2] += pixel[2]
            count += 1
    if not count:
        return []
    return [
        {"hex": _hex(tuple(s / n for s in sums[key])), "percent": round(100 * n / count, 2)}
        for key, n in totals.most_common(120)
    ]


def hue(hex_color: str) -> float:
    r, g, b = (c / 255 for c in _rgb(hex_color))
    return colorsys.rgb_to_hls(r, g, b)[0] * 360


def families(coverage: list[dict[str, Any]], rules: dict[str, Any]) -> list[dict[str, Any]]:
    """Couleurs vives regroupées par teinte (le rouge d'un logo est rendu en plusieurs nuances) :
    [{"hex": nuance la plus présente, "percent": total de la famille}], part décroissante."""
    width = rules["hue_family_degrees"]
    groups: dict[int, list[dict[str, Any]]] = {}
    for c in coverage:
        if saturation(c["hex"]) < rules["vivid_min_saturation"]:
            continue
        if not rules["dark_max"] < luminance(c["hex"]) < rules["light_min"]:
            continue
        key = round(hue(c["hex"]) / width) % round(360 / width)
        groups.setdefault(key, []).append(c)
    out = [
        {
            "hex": max(g, key=lambda c: c["percent"] * saturation(c["hex"]))["hex"],
            "percent": round(sum(c["percent"] for c in g), 2),
            "hue_key": k,
        }
        for k, g in groups.items()
    ]
    return sorted(out, key=lambda f: -f["percent"])


def share(coverage: list[dict[str, Any]], hex_color: str, tolerance: float = 48) -> float:
    """Part d'écran (en %) des teintes proches de `hex_color`."""
    return round(sum(c["percent"] for c in coverage if _distance(c["hex"], hex_color) <= tolerance), 2)


def apply_coverage(
    colors: dict[str, Any], coverage: list[dict[str, Any]], rules: dict[str, Any]
) -> list[str]:
    """Corrige `colors` (mobile_theme.colors du brand-design, entrées ThemeColor) d'après la part d'écran.
    Renvoie les corrections appliquées."""
    if not coverage:
        return []
    fixes: list[str] = []

    def entry(value: str, reason: str) -> dict[str, Any]:
        return {"value": value, "origin": "adapted", "based_on_token": None, "reason": reason}

    # 1. fond : couleur neutre (claire ou sombre) qui domine l'écran
    neutral = [
        c
        for c in coverage
        if saturation(c["hex"]) <= rules["neutral_max_saturation"]
        and (luminance(c["hex"]) >= rules["light_min"] or luminance(c["hex"]) <= rules["dark_max"])
    ]
    if neutral and neutral[0]["percent"] >= rules["background_min_percent"]:
        dominant = neutral[0]["hex"]
        if luminance(dominant) >= rules["white_snap"]:
            dominant = "#FFFFFF"
        current = (colors.get("background") or {}).get("value")
        if not current or _distance(current, dominant) > rules["same_color_distance"]:
            fixes.append(
                f"fond {current} → {dominant} (couleur dominante, {neutral[0]['percent']} % de l'écran)"
            )
            colors["background"] = entry(
                dominant, f"couleur dominante des captures du site ({neutral[0]['percent']} %)"
            )

    # 2. couleur principale : la famille de couleur vive la plus présente, si la principale actuelle
    # n'occupe presque rien (jaune d'un seul bouton face au rouge du logo et des pastilles)
    fams = families(coverage, rules)
    primary = (colors.get("primary") or {}).get("value")
    if fams and primary:
        width = rules["hue_family_degrees"]
        primary_key = round(hue(primary) / width) % round(360 / width)
        primary_share = next((f["percent"] for f in fams if f["hue_key"] == primary_key), 0.0)
        if saturation(primary) < rules["vivid_min_saturation"]:
            primary_share = share(coverage, primary)
        best = dict(fams[0])
        # nuance : une couleur de la charte mesurée en CSS dans la même famille (#E2001A plutôt qu'un
        # pixel sombre du logo), sinon la nuance la plus présente
        same = [
            v["value"]
            for v in colors.values()
            if isinstance(v, dict)
            and isinstance(v.get("value"), str)
            and saturation(v["value"]) >= rules["vivid_min_saturation"]
            and round(hue(v["value"]) / width) % round(360 / width) == best["hue_key"]
        ]
        if same:
            best["hex"] = same[0].upper()
        if (
            best["hue_key"] != primary_key
            and best["percent"] >= rules["primary_min_percent"]
            and best["percent"] >= rules["primary_ratio"] * primary_share
        ):
            fixes.append(
                f"principale {primary} ({primary_share} %) → {best['hex']} ({best['percent']} % de l'écran)"
            )
            accent = (colors.get("accent") or {}).get("value")
            if (
                not accent
                or saturation(accent) < rules["vivid_min_saturation"]
                or (round(hue(accent) / width) % round(360 / width) == best["hue_key"])
            ):
                colors["accent"] = entry(primary, "ancienne couleur principale, peu présente à l'écran")
            colors["primary"] = entry(
                best["hex"], f"couleur vive la plus présente sur les captures du site ({best['percent']} %)"
            )
    return fixes
