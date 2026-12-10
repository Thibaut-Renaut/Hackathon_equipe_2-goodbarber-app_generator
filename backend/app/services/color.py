"""Couleurs : lecture des valeurs CSS calculées, conversions, écart perceptuel (CIEDE2000), contraste WCAG 2.x
et regroupement des teintes proches pondéré par la surface.

Code pur et déterministe (aucun appel externe). Les seuils réglables sont dans config/brand.json ; les
seuils WCAG (4,5:1 et 3:1) sont ceux de la norme, pas des réglages.
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterable
from dataclasses import dataclass, field

WCAG_AA_NORMAL = 4.5
WCAG_AA_LARGE = 3.0

_HEX = re.compile(r"^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
_FUNC = re.compile(r"^(rgba?|oklab|oklch|color)\((.*)\)$", re.IGNORECASE)


@dataclass(frozen=True)
class RGBA:
    """Couleur sRGB : canaux 0–255 (entiers), alpha 0–1."""

    r: int
    g: int
    b: int
    a: float = 1.0

    @property
    def hex(self) -> str:
        """#rrggbb si opaque, sinon #rrggbbaa (format HexColor de common.schema.json)."""
        base = f"#{self.r:02x}{self.g:02x}{self.b:02x}"
        return base if self.a >= 1.0 else base + f"{round(self.a * 255):02x}"

    @property
    def opaque_hex(self) -> str:
        return f"#{self.r:02x}{self.g:02x}{self.b:02x}"


def _clamp255(value: float) -> int:
    return max(0, min(255, round(value)))


def _split_args(body: str) -> tuple[list[str], str | None]:
    """« r, g, b, a » ou « r g b / a » -> (composantes, alpha)."""
    alpha = None
    if "/" in body:
        body, alpha = body.split("/", 1)
        alpha = alpha.strip()
    parts = [p for p in re.split(r"[\s,]+", body.strip()) if p]
    if alpha is None and len(parts) == 4:
        alpha = parts.pop()
    return parts, alpha


def _number(token: str, *, percent_scale: float = 1.0) -> float:
    token = token.strip().lower()
    if token == "none":
        return 0.0
    if token.endswith("%"):
        return float(token[:-1]) / 100 * percent_scale
    if token.endswith("deg"):
        return float(token[:-3])
    return float(token)


def _alpha(token: str | None) -> float:
    if token is None:
        return 1.0
    return max(0.0, min(1.0, _number(token)))


def _encode_srgb(linear: float) -> float:
    linear = max(0.0, min(1.0, linear))
    return 12.92 * linear if linear <= 0.0031308 else 1.055 * linear ** (1 / 2.4) - 0.055


def _decode_srgb(channel: float) -> float:
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def _from_oklab(lightness: float, a: float, b: float, alpha: float) -> RGBA:
    l_ = lightness + 0.3963377774 * a + 0.2158037573 * b
    m_ = lightness - 0.1055613458 * a - 0.0638541728 * b
    s_ = lightness - 0.0894841775 * a - 1.2914855480 * b
    lc, mc, sc = l_**3, m_**3, s_**3
    red = 4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc
    green = -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc
    blue = -0.0041960863 * lc - 0.7034186147 * mc + 1.7076147010 * sc
    return RGBA(*(_clamp255(_encode_srgb(c) * 255) for c in (red, green, blue)), alpha)


def parse_css_color(value: str | None) -> RGBA | None:
    """Lit une couleur telle que la renvoie getComputedStyle (rgb/rgba, mais aussi oklab/oklch/color(srgb)
    pour les sites qui les déclarent) ou un hex. Retourne None si la valeur n'est pas une couleur lisible
    (« none », dégradé, lab()…) : l'appelant la compte comme non mesurée, sans l'inventer."""
    if not value:
        return None
    text = value.strip()
    if text.lower() == "transparent":
        return RGBA(0, 0, 0, 0.0)
    if _HEX.match(text):
        digits = text[1:]
        if len(digits) in (3, 4):
            digits = "".join(c * 2 for c in digits)
        alpha = int(digits[6:8], 16) / 255 if len(digits) == 8 else 1.0
        return RGBA(int(digits[0:2], 16), int(digits[2:4], 16), int(digits[4:6], 16), round(alpha, 4))
    match = _FUNC.match(text)
    if not match:
        return None
    kind, body = match.group(1).lower(), match.group(2)
    try:
        if kind == "color":
            space, _, rest = body.strip().partition(" ")
            if space.lower() != "srgb":
                return None
            parts, alpha = _split_args(rest)
            r, g, b = (_number(p) * 255 for p in parts[:3])
            return RGBA(_clamp255(r), _clamp255(g), _clamp255(b), _alpha(alpha))
        parts, alpha = _split_args(body)
        if len(parts) < 3:
            return None
        if kind in ("rgb", "rgba"):
            r, g, b = (_number(p, percent_scale=255) for p in parts[:3])
            return RGBA(_clamp255(r), _clamp255(g), _clamp255(b), _alpha(alpha))
        if kind == "oklab":
            return _from_oklab(_number(parts[0]), _number(parts[1]), _number(parts[2]), _alpha(alpha))
        # oklch
        lightness, chroma, hue = _number(parts[0]), _number(parts[1]), _number(parts[2])
        rad = math.radians(hue)
        return _from_oklab(lightness, chroma * math.cos(rad), chroma * math.sin(rad), _alpha(alpha))
    except (ValueError, IndexError):
        return None


def from_hex(value: str) -> RGBA:
    color = parse_css_color(value)
    if color is None or not value.startswith("#"):
        raise ValueError(f"Couleur hex invalide : {value!r}")
    return color


# --- Contraste WCAG 2.x -----------------------------------------------------------------------------


def relative_luminance(color: RGBA) -> float:
    r, g, b = (_decode_srgb(c / 255) for c in (color.r, color.g, color.b))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def composite(foreground: RGBA, background: RGBA) -> RGBA:
    """Couleur vue d'un premier plan semi-transparent posé sur un fond opaque."""
    a = foreground.a
    return RGBA(
        _clamp255(foreground.r * a + background.r * (1 - a)),
        _clamp255(foreground.g * a + background.g * (1 - a)),
        _clamp255(foreground.b * a + background.b * (1 - a)),
    )


def contrast_ratio(foreground: RGBA | str, background: RGBA | str) -> float:
    fg = from_hex(foreground) if isinstance(foreground, str) else foreground
    bg = from_hex(background) if isinstance(background, str) else background
    if bg.a < 1.0:
        raise ValueError("Le fond d'un calcul de contraste doit être opaque")
    if fg.a < 1.0:
        fg = composite(fg, bg)
    l1, l2 = sorted((relative_luminance(fg), relative_luminance(bg)), reverse=True)
    return (l1 + 0.05) / (l2 + 0.05)


def passes_aa(ratio: float, *, large_text: bool = False) -> bool:
    return ratio >= (WCAG_AA_LARGE if large_text else WCAG_AA_NORMAL)


def contrast_check(foreground: str, background: str, *, large_text: bool = False) -> dict:
    """Élément de brand-design.mobile_theme.contrast_checks (ratio arrondi au centième, vers le bas pour ne
    jamais afficher « 4.50 » pour un 4,497 qui échoue)."""
    ratio = contrast_ratio(foreground, background)
    return {
        "foreground": foreground,
        "background": background,
        "ratio": max(1.0, math.floor(ratio * 100) / 100),
        "passes_aa": passes_aa(ratio, large_text=large_text),
    }


# --- Écart perceptuel ---------------------------------------------------------------------------------

_D65 = (0.95047, 1.0, 1.08883)


def to_lab(color: RGBA) -> tuple[float, float, float]:
    """sRGB -> CIE L*a*b* (illuminant D65)."""
    r, g, b = (_decode_srgb(c / 255) for c in (color.r, color.g, color.b))
    x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / _D65[0]
    y = (0.2126729 * r + 0.7151522 * g + 0.0721750 * b) / _D65[1]
    z = (0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / _D65[2]

    def f(t: float) -> float:
        return t ** (1 / 3) if t > (6 / 29) ** 3 else t / (3 * (6 / 29) ** 2) + 4 / 29

    fx, fy, fz = f(x), f(y), f(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def delta_e_2000(lab1: tuple[float, float, float], lab2: tuple[float, float, float]) -> float:
    """CIEDE2000 (Sharma, Wu, Dalal 2005), kL = kC = kH = 1."""
    l1, a1, b1 = lab1
    l2, a2, b2 = lab2
    c1, c2 = math.hypot(a1, b1), math.hypot(a2, b2)
    c_mean = (c1 + c2) / 2
    g = 0.5 * (1 - math.sqrt(c_mean**7 / (c_mean**7 + 25**7)))
    a1p, a2p = (1 + g) * a1, (1 + g) * a2
    c1p, c2p = math.hypot(a1p, b1), math.hypot(a2p, b2)
    h1p = math.degrees(math.atan2(b1, a1p)) % 360 if c1p else 0.0
    h2p = math.degrees(math.atan2(b2, a2p)) % 360 if c2p else 0.0

    dlp, dcp = l2 - l1, c2p - c1p
    if c1p * c2p == 0:
        dhp = 0.0
    elif abs(h2p - h1p) <= 180:
        dhp = h2p - h1p
    elif h2p - h1p > 180:
        dhp = h2p - h1p - 360
    else:
        dhp = h2p - h1p + 360
    dhp_big = 2 * math.sqrt(c1p * c2p) * math.sin(math.radians(dhp / 2))

    lp_mean, cp_mean = (l1 + l2) / 2, (c1p + c2p) / 2
    if c1p * c2p == 0:
        hp_mean = h1p + h2p
    elif abs(h1p - h2p) <= 180:
        hp_mean = (h1p + h2p) / 2
    elif h1p + h2p < 360:
        hp_mean = (h1p + h2p + 360) / 2
    else:
        hp_mean = (h1p + h2p - 360) / 2

    t = (
        1
        - 0.17 * math.cos(math.radians(hp_mean - 30))
        + 0.24 * math.cos(math.radians(2 * hp_mean))
        + 0.32 * math.cos(math.radians(3 * hp_mean + 6))
        - 0.20 * math.cos(math.radians(4 * hp_mean - 63))
    )
    d_theta = 30 * math.exp(-(((hp_mean - 275) / 25) ** 2))
    r_c = 2 * math.sqrt(cp_mean**7 / (cp_mean**7 + 25**7))
    s_l = 1 + (0.015 * (lp_mean - 50) ** 2) / math.sqrt(20 + (lp_mean - 50) ** 2)
    s_c = 1 + 0.045 * cp_mean
    s_h = 1 + 0.015 * cp_mean * t
    r_t = -math.sin(math.radians(2 * d_theta)) * r_c
    return math.sqrt(
        (dlp / s_l) ** 2 + (dcp / s_c) ** 2 + (dhp_big / s_h) ** 2 + r_t * (dcp / s_c) * (dhp_big / s_h)
    )


def delta_e(color1: RGBA | str, color2: RGBA | str) -> float:
    c1 = from_hex(color1) if isinstance(color1, str) else color1
    c2 = from_hex(color2) if isinstance(color2, str) else color2
    return delta_e_2000(to_lab(c1), to_lab(c2))


# --- Regroupement -------------------------------------------------------------------------------------


@dataclass
class ColorCluster:
    """Teintes proches regroupées ; `representative` = membre de plus grande surface (valeur réellement
    mesurée, jamais une moyenne inventée)."""

    representative: str
    weight: float
    members: dict[str, float] = field(default_factory=dict)  # hex -> surface


def cluster_colors(weighted: Iterable[tuple[str, float]], threshold: float) -> list[ColorCluster]:
    """Regroupe des couleurs (hex opaques) dont l'écart CIEDE2000 au représentant est < `threshold`.
    Glouton par surface décroissante : la couleur la plus visible devient représentante. Tri final par
    surface décroissante."""
    totals: dict[str, float] = {}
    for hex_value, weight in weighted:
        key = hex_value.lower()
        totals[key] = totals.get(key, 0.0) + weight
    clusters: list[ColorCluster] = []
    labs: list[tuple[float, float, float]] = []
    for hex_value, weight in sorted(totals.items(), key=lambda kv: (-kv[1], kv[0])):
        lab = to_lab(from_hex(hex_value))
        for cluster, cluster_lab in zip(clusters, labs, strict=True):
            if delta_e_2000(lab, cluster_lab) < threshold:
                cluster.members[hex_value] = weight
                cluster.weight += weight
                break
        else:
            clusters.append(ColorCluster(hex_value, weight, {hex_value: weight}))
            labs.append(lab)
    return sorted(clusters, key=lambda c: (-c.weight, c.representative))
