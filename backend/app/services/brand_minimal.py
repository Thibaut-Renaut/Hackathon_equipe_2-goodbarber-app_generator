"""Charte graphique MINIMALE (P04) — point de remplacement unique pour P07.

`extract_brand_minimal()` rend l'accueil avec Playwright (viewport mobile) et lit les styles CALCULÉS :
fond du header, fond des boutons, couleur et fond du texte, police des titres (h1) et du texte (body) ;
logo = première image du header inventoriée par l'extraction mécanique. Aucune IA, aucune vision.

P07 (coéquipier) remplace ce module par ComputedStyleSampler + LogoRanker + agent `brand` : le nœud
`brand_extraction` n'appelle que cette fonction, de signature stable. Les conversions de couleur ci-dessous
sont volontairement locales (P07 fournit `services/color.py`).
"""

from __future__ import annotations

import json
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from app.contracts.schema_registry import schema_version
from app.core.errors import AppError
from app.providers.base import BrowserRenderer, ProviderCallContext
from app.storage.files import ProjectPaths, atomic_write_json

_RGB = re.compile(r"rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)")
BROWSER_DEFAULT_LINK = "#0000EE"
BUTTON_SELECTORS = ("button", ".btn", "[class*='button']", "a[href*='reserv']", "a[href*='book']")


@dataclass
class BrandOutcome:
    brand: dict[str, Any]
    warnings: list[str] = field(default_factory=list)
    errors: list[AppError] = field(default_factory=list)
    screenshots: list[str] = field(default_factory=list)


def css_to_hex(value: str | None) -> str | None:
    """'rgb(31, 94, 75)' → '#1F5E4B' ; transparent ou alpha < 0,5 → None."""
    if not value:
        return None
    value = value.strip().lower()
    if value.startswith("#") and len(value) in (4, 7):
        if len(value) == 4:
            value = "#" + "".join(c * 2 for c in value[1:])
        return value.upper()
    match = _RGB.match(value)
    if not match:
        return None
    alpha = match.group(4)
    if alpha is not None:
        a = float(alpha[:-1]) / 100 if alpha.endswith("%") else float(alpha)
        if a < 0.5:
            return None
    r, g, b = (max(0, min(255, round(float(match.group(i))))) for i in (1, 2, 3))
    return f"#{r:02X}{g:02X}{b:02X}"


def _luminance(hex_color: str) -> float:
    channels = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    linear = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def contrast_ratio(foreground: str, background: str) -> float:
    lighter, darker = sorted((_luminance(foreground), _luminance(background)), reverse=True)
    return round((lighter + 0.05) / (darker + 0.05), 2)


def best_text_on(background: str) -> str:
    return (
        "#FFFFFF"
        if contrast_ratio("#FFFFFF", background) >= contrast_ratio("#000000", background)
        else "#000000"
    )


def _first_family(value: str | None) -> tuple[str | None, list[str]]:
    if not value:
        return None, []
    families = [f.strip().strip("'\"") for f in value.split(",") if f.strip()]
    return (families[0], families[1:]) if families else (None, [])


def _style(styles: dict[str, Any], selector: str, prop: str) -> str | None:
    return (styles.get(selector) or {}).get("values", {}).get(prop)


def styles_from_branding(branding: dict[str, Any]) -> dict[str, Any]:
    """Format `branding` de Firecrawl → même forme que nos styles calculés (sélecteur → values).

    Correspondance : colors.primary → header ; components.buttonPrimary.background (sinon colors.accent) →
    bouton ; colors.background / textPrimary → body ; colors.link → a ; typography.fontFamilies → h1 / body.
    """
    colors = branding.get("colors") or {}
    components = branding.get("components") or {}
    families = (branding.get("typography") or {}).get("fontFamilies") or {}
    fonts = [f for f in branding.get("fonts") or [] if isinstance(f, dict) and f.get("family")]

    def font(*roles: str) -> str | None:
        return next((f["family"] for f in fonts if f.get("role") in roles), None)

    body_font = families.get("primary") or font("body", "primary")
    heading_font = families.get("heading") or font("heading") or body_font
    primary_button = components.get("buttonPrimary") or {}
    button = primary_button.get("background") or colors.get("accent")
    background = css_to_hex(colors.get("background"))

    def readable_on(bg: str | None, *candidates: str | None) -> str | None:
        """Première couleur candidate lisible (AA) sur `bg` ; Firecrawl donne parfois un texte invisible."""
        bg_hex = css_to_hex(bg)
        for candidate in candidates:
            hex_value = css_to_hex(candidate)
            if hex_value and (bg_hex is None or contrast_ratio(hex_value, bg_hex) >= 4.5):
                return hex_value
        return None

    text = readable_on(
        background,
        colors.get("textPrimary"),
        (components.get("input") or {}).get("textColor"),
        primary_button.get("textColor"),
        colors.get("textSecondary"),
        colors.get("link"),
    )

    def entry(**props: str | None) -> dict[str, Any]:
        return {"count": None, "values": {k.replace("_", "-"): v for k, v in props.items() if v}}

    return {
        "header": entry(
            background_color=colors.get("primary"),
            color=readable_on(
                colors.get("primary"), primary_button.get("textColor"), colors.get("textPrimary")
            ),
        ),
        "button": entry(background_color=button),
        "body": entry(background_color=background, color=text, font_family=body_font),
        "a": entry(color=colors.get("link")),
        "h1": entry(font_family=heading_font),
    }


async def extract_brand_minimal(
    *,
    project_id: str,
    version: int,
    home_document: dict[str, Any] | None,
    assets: list[dict[str, Any]],
    renderer: BrowserRenderer,
    ctx: ProviderCallContext,
    paths: ProjectPaths,
    branding: Callable[[str], Awaitable[dict[str, Any]]] | None = None,
) -> BrandOutcome:
    outcome = BrandOutcome(brand={})
    styles: dict[str, Any] = {}
    doc_ref = home_document["document_id"] if home_document else None
    if home_document is not None:
        try:
            render = await renderer.render(
                home_document.get("final_url") or home_document["url"],
                ctx=ctx,
                viewport="mobile",
                screenshot=True,
            )
            styles = render.computed_styles
            outcome.screenshots = render.screenshot_paths
            atomic_write_json(
                paths.styles / f"{doc_ref}_mobile.json",
                {
                    "url": render.final_url,
                    "computed_styles": styles,
                    "loaded_fonts": render.loaded_fonts,
                    "hidden_overlays": render.hidden_overlays,
                },
            )
        except AppError as exc:
            outcome.errors.append(exc)
            outcome.warnings.append(f"Rendu de l'accueil impossible : {exc.message[:200]}")
    else:
        outcome.warnings.append("Aucune page d'accueil collectée : charte non mesurée")

    via = "playwright"

    def has_brand_color(measured: dict[str, Any]) -> bool:
        return any(
            css_to_hex(_style(measured, sel, "background-color"))
            for sel in ("header", "nav", *BUTTON_SELECTORS)
        )

    # secours Firecrawl : rendu refusé OU rendu sans aucune couleur de marque (en-tête / bouton transparents)
    if home_document is not None and branding is not None and not (styles and has_brand_color(styles)):
        url = home_document.get("final_url") or home_document["url"]
        try:
            raw = await branding(url)
            measured = styles_from_branding(raw)
            atomic_write_json(
                paths.styles / f"{doc_ref}_firecrawl_branding.json", {"url": url, "branding": raw}
            )
            if has_brand_color(measured) or not styles:  # sinon : on garde la mesure locale
                styles, via = measured, "firecrawl"
                outcome.warnings.append(
                    "Charte mesurée par Firecrawl (format branding) : "
                    + (
                        "rendu local refusé"
                        if not outcome.screenshots
                        else "aucune couleur de marque au rendu local"
                    )
                )
        except AppError as exc:
            outcome.errors.append(exc)
            outcome.warnings.append(f"Branding Firecrawl indisponible : {exc.message[:200]}")

    tokens: list[dict[str, Any]] = []

    def token(name: str, value: str | None, role: str, selector: str) -> str | None:
        if value is None or doc_ref is None:
            return None
        tokens.append(
            {
                "token": name,
                "value": value,
                "role": role,
                "observation_type": "browser_computed",
                "observed_on": [selector if via == "playwright" else f"firecrawl branding → {selector}"],
                "occurrences": (styles.get(selector) or {}).get("count"),
                "source_refs": [doc_ref],
            }
        )
        return name

    header_bg = css_to_hex(_style(styles, "header", "background-color")) or css_to_hex(
        _style(styles, "nav", "background-color")
    )
    header_text = css_to_hex(_style(styles, "header", "color"))
    button_selector, button_bg = next(
        ((s, c) for s in BUTTON_SELECTORS if (c := css_to_hex(_style(styles, s, "background-color")))),
        (None, None),
    )
    body_bg = css_to_hex(_style(styles, "body", "background-color"))
    text = css_to_hex(_style(styles, "body", "color")) or css_to_hex(_style(styles, "p", "color"))
    link = css_to_hex(_style(styles, "a", "color"))
    if link == BROWSER_DEFAULT_LINK:
        outcome.warnings.append("Couleur de lien = bleu par défaut du navigateur : ignorée")
        link = None

    t_header = token("header-bg", header_bg, "header_bg", "header")
    t_header_text = token("header-text", header_text, "header_text", "header")
    t_button = token("button-bg", button_bg, "button_bg", button_selector or "button")
    t_body = token("body-bg", body_bg, "background", "body")
    t_text = token("body-text", text, "text", "body")
    token("link", link, "link", "a")

    def observed(value: str, based_on: str | None) -> dict[str, Any]:
        return {"value": value, "origin": "observed", "based_on_token": based_on, "reason": None}

    def proposal(value: str, reason: str) -> dict[str, Any]:
        return {"value": value, "origin": "generated_proposal", "based_on_token": None, "reason": reason}

    primary_value = button_bg or header_bg
    colors: dict[str, Any] = {
        "primary": observed(primary_value, t_button or t_header)
        if primary_value
        else proposal("#333333", "aucune couleur de marque mesurée : gris neutre proposé"),
        "background": observed(body_bg, t_body)
        if body_bg
        else {
            "value": "#FFFFFF",
            "origin": "adapted",
            "based_on_token": None,
            "reason": "fond transparent sur le site : blanc du navigateur",
        },
        "text": observed(text, t_text) if text else proposal("#222222", "couleur de texte non mesurée"),
    }
    if header_bg:
        colors["navbar_bg"] = observed(header_bg, t_header)
        if header_text and contrast_ratio(header_text, header_bg) >= 4.5:
            colors["navbar_text"] = observed(header_text, t_header_text)
        else:
            colors["navbar_text"] = proposal(best_text_on(header_bg), "contraste AA sur le fond du header")
    primary_hex = colors["primary"]["value"]
    if header_text and header_bg == primary_hex and contrast_ratio(header_text, primary_hex) >= 4.5:
        colors["text_on_primary"] = observed(header_text, t_header_text)  # texte réel du site sur sa couleur
    else:
        colors["text_on_primary"] = proposal(
            best_text_on(primary_hex), "contraste AA sur la couleur principale"
        )

    heading_family, heading_fallbacks = _first_family(_style(styles, "h1", "font-family"))
    body_family, body_fallbacks = _first_family(_style(styles, "body", "font-family"))
    typography = []
    for role, family, fallbacks, selector in (
        ("heading", heading_family, heading_fallbacks, "h1"),
        ("body", body_family, body_fallbacks, "body"),
    ):
        if family and doc_ref:
            typography.append(
                {
                    "role": role,
                    "font_family": family,
                    "fallbacks": fallbacks,
                    "font_source": "unknown",
                    "font_asset_ref": None,
                    "weight": _style(styles, selector, "font-weight"),
                    "size": _style(styles, selector, "font-size"),
                    "line_height": _style(styles, selector, "line-height"),
                    "letter_spacing": _style(styles, selector, "letter-spacing"),
                    "text_transform": _style(styles, selector, "text-transform"),
                    "observation_type": "browser_computed",
                    "source_refs": [doc_ref],
                }
            )

    def theme_font(family: str | None, fallbacks: list[str], other: str | None) -> dict[str, Any]:
        if family:
            return {
                "family": family,
                "origin": "observed",
                "fallback": (fallbacks or [None])[-1],
                "reason": None,
            }
        if other:
            return {
                "family": other,
                "origin": "adapted",
                "fallback": None,
                "reason": "police du texte réutilisée",
            }
        return {
            "family": "system-ui",
            "origin": "generated_proposal",
            "fallback": "sans-serif",
            "reason": "aucune police mesurée",
        }

    checks = []
    for fg_key, bg_key in (
        ("text", "background"),
        ("text_on_primary", "primary"),
        ("navbar_text", "navbar_bg"),
    ):
        if fg_key in colors and bg_key in colors:
            ratio = contrast_ratio(colors[fg_key]["value"], colors[bg_key]["value"])
            checks.append(
                {"foreground": fg_key, "background": bg_key, "ratio": ratio, "passes_aa": ratio >= 4.5}
            )

    logo = next(
        (
            a
            for a in assets
            if a["asset_type"] == "logo" and a.get("detection_context", {}).get("html_location") == "header"
        ),
        None,
    )
    images = [a for a in assets if a["asset_type"] in ("photo", "logo", "logo_variant")]
    missing = [
        name
        for name, value in (
            ("couleur du header", header_bg),
            ("couleur des boutons", button_bg),
            ("police des titres", heading_family),
            ("logo", logo),
        )
        if not value
    ]
    observations = []
    if doc_ref and tokens:
        observations.append(
            {
                "observation": "Couleurs et polices mesurées sur l'accueil (styles calculés, mobile)."
                if via == "playwright"
                else "Couleurs et polices calculées par Firecrawl (format branding) sur l'accueil rendu.",
                "observation_type": "browser_computed",
                "evidence_refs": [doc_ref],
            }
        )
    if logo:
        observations.append(
            {
                "observation": "Logo : première image du header de l'accueil.",
                "observation_type": "browser_computed",
                "evidence_refs": [logo["asset_id"]],
            }
        )
    outcome.brand = {
        "schema_version": schema_version("brand-design"),
        "project_id": project_id,
        "version": version,
        "logos": {
            "status": "found" if logo else "not_found",
            "primary_logo_ref": logo["asset_id"] if logo else None,
            "variant_refs": [a["asset_id"] for a in assets if a["asset_type"] == "logo_variant"],
            "favicon_ref": None,
            "app_icon_candidate_ref": logo["asset_id"] if logo else None,
            "selection_reason": "première image du header (P04 ; classement LogoRanker en P07)"
            if logo
            else None,
        },
        "design_tokens": {
            "colors": tokens,
            "typography": typography,
            "spacing": [],
            "radii": [],
            "shadows": [],
            "breakpoints": [],
        },
        "mobile_theme": {
            "colors": colors,
            "fonts": {
                "heading": theme_font(heading_family, heading_fallbacks, body_family),
                "body": theme_font(body_family, body_fallbacks, heading_family),
            },
            "corner_style": "unknown",
            "photo_style": None,
            "style_keywords": [],
            "contrast_checks": checks,
        },
        "visual_observations": observations,
        "proposals": [],
        "coverage": {
            "pages_sampled": 1 if styles else 0,
            "logos_found": 1 if logo else 0,
            "images_found": len(images),
            "elements_measured": sum(int(v.get("count") or 0) for v in styles.values()),
            "screenshots_examined": 0,
            "vision_calls": 0,
            "missing_items": missing,
        },
    }
    return outcome


def describe_theme(brand: dict[str, Any]) -> str:
    """Résumé compact du thème pour les prompts (valeurs + origine), avec le style de la charte (coins,
    photos, mots-clés) sur lequel l'architecte appuie ses choix de design (ADR-085)."""
    theme = brand["mobile_theme"]
    return json.dumps(
        {
            "colors": {k: f"{v['value']} ({v['origin']})" for k, v in theme["colors"].items()},
            "fonts": {k: f"{v['family']} ({v['origin']})" for k, v in theme["fonts"].items()},
            "corner_style": theme.get("corner_style") or "unknown",
            "photo_style": theme.get("photo_style"),
            "style_keywords": theme.get("style_keywords") or [],
        },
        ensure_ascii=False,
    )
