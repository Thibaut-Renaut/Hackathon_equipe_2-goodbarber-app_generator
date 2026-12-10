"""Inventaire des médias (Digital Asset Intelligence) et classement déterministe des logos.

AssetInventoryService
  1. détecte dans le HTML de chaque page : <img> (src, srcset, data-src, alt, emplacement header/nav/hero/
     main/footer, lien vers l'accueil), SVG inline (zones logo), favicon, apple-touch-icon, manifest (icônes),
     og:image, JSON-LD `logo` (+ licence/crédit des ImageObject), images de fond CSS, polices (@font-face,
     preload, fichiers fournis par le ComputedStyleSampler), vidéos (référencées seulement) ;
  2. télécharge de façon bornée (UrlSafety à chaque redirection, PolicyGuard `http_get`, taille par fichier,
     budget `assets.max_download_mb`, `crawling.max_assets_per_page`, timeout, retries bornés) ;
  3. analyse (Pillow pour les images matricielles, lecture textuelle sans rendu pour les SVG) : format,
     dimensions, transparence, couleurs dominantes, SHA-256, doublons ;
  4. statut de réutilisation : `owned_by_entity_presumed` pour les domaines officiels, `unknown` sinon ;
  5. produit un `asset-inventory` valide (vérifié avant retour).

LogoRanker : score = somme de poids (config/brand.json) sur des indices observables ; les variantes d'un même
logo (suffixes -white, -horizontal, @2x…) sont regroupées ; le top N est transmis à l'agent brand.

Le contenu des fichiers est une donnée non fiable : rien n'est exécuté ni rendu ; un SVG est lu comme
du texte.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import io
import json
import re
import unicodedata
import warnings
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import PurePosixPath
from typing import Any
from urllib.parse import unquote, urljoin, urlsplit

import httpx
from PIL import Image, UnidentifiedImageError

from app.contracts.schema_registry import validate
from app.core.config import Settings, get_settings
from app.core.errors import AppError, ErrorCode
from app.core.http import _retry_delay
from app.core.ids import new_id
from app.core.policy import PolicyGuard
from app.core.security import UrlSafety
from app.providers.base import ProviderCallContext
from app.storage.files import ProjectPaths, atomic_write_bytes, sha256_bytes

TOOL = "http_get"
SCHEMA_VERSION = "2.0.0"

_VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
_CSS_URL = re.compile(r"url\(\s*(['\"]?)(.*?)\1\s*\)", re.IGNORECASE)
_FONT_FACE = re.compile(r"@font-face\s*{([^}]*)}", re.IGNORECASE)
_BG_DECL = re.compile(r"background(?:-image)?\s*:[^;}]*", re.IGNORECASE)
_SVG_DIM = re.compile(r"^\s*([\d.]+)\s*(px)?\s*$")
_SVG_COLOR = re.compile(
    r"(?:fill|stroke|stop-color|color)\s*[:=]\s*[\"']?\s*(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3})\b"
)
_SIZE_TOKEN = re.compile(r"^\d+(x\d+)?$|^\d+w$")


# --- modèles internes --------------------------------------------------------------------------------


@dataclass
class AssetPage:
    """Page dont on inventorie les médias : URL finale, document source (doc_*) et HTML (Firecrawl ou
    Playwright). `font_urls` : fichiers de police relevés par le ComputedStyleSampler (font_files)."""

    url: str
    document_id: str
    html: str
    font_urls: list[str] = field(default_factory=list)


@dataclass
class Candidate:
    url: str
    # img | svg_inline | data_uri | favicon | touch_icon | og_image | css_background | font | video
    kind: str
    document_id: str
    page_url: str
    html_location: str = "other"
    css_selector: str | None = None
    alt: str | None = None
    linked_to_home: bool | None = None
    hero: bool = False
    json_ld_logo: bool = False
    inline_bytes: bytes | None = None
    license: str | None = None
    attribution: str | None = None

    @property
    def filename(self) -> str | None:
        if self.inline_bytes is not None:
            return None
        name = PurePosixPath(unquote(urlsplit(self.url).path)).name
        return name or None


@dataclass
class LogoCandidate:
    asset_id: str
    score: float
    reasons: list[str]


@dataclass
class AssetInventoryResult:
    inventory: dict[str, Any]  # asset-inventory valide
    logo_candidates: list[LogoCandidate]  # top N, score décroissant
    primary_logo_ref: str | None
    variant_refs: list[str]
    favicon_ref: str | None
    app_icon_candidate_ref: str | None
    logo_status: str  # brand-design.logos.status : found | found_low_quality | not_found
    errors: list[dict[str, Any]]  # erreurs normalisées (agent-result.errors[]) + asset_id


# --- détection HTML ----------------------------------------------------------------------------------


def _norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in text if not unicodedata.combining(c))


def _best_from_srcset(srcset: str) -> str | None:
    best: tuple[float, str] | None = None
    for part in srcset.split(","):
        bits = part.strip().split()
        if not bits:
            continue
        weight = 1.0
        if len(bits) > 1:
            descriptor = bits[1].lower()
            try:
                weight = float(descriptor[:-1]) if descriptor[-1] in "wx" else 1.0
            except ValueError:
                weight = 1.0
        if best is None or weight > best[0]:
            best = (weight, bits[0])
    return best[1] if best else None


class _Detector(HTMLParser):
    def __init__(self, page: AssetPage, hero_keywords: list[str], font_exts: list[str]) -> None:
        super().__init__(convert_charrefs=True)
        self.page = page
        self.base_url = page.url
        self.hero_keywords = hero_keywords
        self.font_exts = tuple(font_exts)
        self.stack: list[dict[str, Any]] = []
        self.found: list[Candidate] = []
        self.manifests: list[str] = []
        self.json_ld: list[str] = []
        self.styles: list[str] = []
        self._text_target: list[str] | None = None
        self._svg_depth = 0
        self._svg_start: int | None = None
        self._svg_ctx: dict[str, Any] = {}
        self._svg_count = 0
        self._data_count = 0
        # HTMLParser compte les lignes sur « \n » uniquement : même découpage ici
        self._line_offsets = [0] + [m.end() for m in re.finditer("\n", page.html)]

    # contexte ---------------------------------------------------------------------------------------

    def _offset(self) -> int:
        line, col = self.getpos()
        return self._line_offsets[line - 1] + col

    def _context(self) -> dict[str, Any]:
        location, hero, href = "other", False, None
        for frame in self.stack:
            if frame["location"]:
                location = frame["location"] if location in ("other", "main") else location
            hero = hero or frame["hero"]
            href = frame["href"] or href
        if location in ("other", "main") and hero:
            location = "hero"
        return {"location": location, "hero": hero, "href": href}

    def _linked_home(self, href: str | None) -> bool | None:
        if href is None:
            return None
        target = urlsplit(urljoin(self.base_url, href))
        page = urlsplit(self.base_url)
        same_host = (target.hostname or "").removeprefix("www.") == (page.hostname or "").removeprefix("www.")
        return same_host and target.path.rstrip("/") in ("", "/index.html", "/index.php", "/accueil", "/home")

    @staticmethod
    def _selector(tag: str, attrs: dict[str, str]) -> str:
        sel = tag
        if attrs.get("id"):
            sel += f"#{attrs['id'][:40]}"
        classes = (attrs.get("class") or "").split()[:2]
        sel += "".join(f".{c[:40]}" for c in classes)
        return sel

    def _add(self, url: str | None, kind: str, **extra: Any) -> None:
        if not url:
            return
        url = url.strip()
        if url.startswith("data:"):
            decoded = _decode_data_uri(url)
            if decoded is None:
                return
            self._data_count += 1
            extra["inline_bytes"] = decoded
            url = f"{self.base_url.split('#')[0]}#data-uri-{self._data_count}"
            kind = "data_uri" if kind == "img" else kind
        else:
            url = urljoin(self.base_url, url)
            if urlsplit(url).scheme not in ("http", "https"):
                return
        self.found.append(
            Candidate(url=url, kind=kind, document_id=self.page.document_id, page_url=self.page.url, **extra)
        )

    # HTMLParser -------------------------------------------------------------------------------------

    def handle_starttag(self, tag: str, attrs_list: list[tuple[str, str | None]]) -> None:
        attrs = {k.lower(): (v or "") for k, v in attrs_list}
        if self._svg_depth:
            if tag == "svg":
                self._svg_depth += 1
            return
        ident = _norm(f"{attrs.get('id', '')} {attrs.get('class', '')} {attrs.get('role', '')}")
        ctx = self._context()

        if tag == "base" and attrs.get("href"):
            self.base_url = urljoin(self.page.url, attrs["href"])
        elif tag == "img":
            src = attrs.get("src") or attrs.get("data-src") or attrs.get("data-lazy-src")
            srcset = attrs.get("srcset") or attrs.get("data-srcset")
            if srcset and (best := _best_from_srcset(srcset)):
                src = best if not src or src.startswith("data:") else src
            self._add(
                src,
                "img",
                html_location=ctx["location"],
                css_selector=self._selector(tag, attrs),
                alt=attrs.get("alt") or None,
                linked_to_home=self._linked_home(ctx["href"]),
                hero=ctx["hero"],
            )
        elif tag == "svg":
            self._svg_depth = 1
            self._svg_start = self._offset()
            self._svg_ctx = {"ctx": ctx, "ident": ident, "attrs": attrs}
        elif tag == "link":
            rel = attrs.get("rel", "").lower().split()
            href = attrs.get("href")
            if "apple-touch-icon" in rel or "apple-touch-icon-precomposed" in rel:
                self._add(
                    href, "touch_icon", html_location="link_icon", css_selector="link[rel=apple-touch-icon]"
                )
            elif "icon" in rel or "mask-icon" in rel:
                self._add(href, "favicon", html_location="link_icon", css_selector="link[rel=icon]")
            elif "manifest" in rel and href:
                self.manifests.append(urljoin(self.base_url, href))
            elif "preload" in rel and attrs.get("as") == "font":
                self._add(href, "font", html_location="other", css_selector="link[rel=preload][as=font]")
        elif tag == "meta":
            prop = (attrs.get("property") or attrs.get("name") or "").lower()
            if prop in ("og:image", "og:image:url", "og:image:secure_url", "twitter:image"):
                self._add(
                    attrs.get("content"), "og_image", html_location="meta_og", css_selector=f"meta[{prop}]"
                )
        elif (
            tag in ("video", "source")
            and attrs.get("src")
            and (tag == "video" or (self.stack and self.stack[-1]["tag"] == "video"))
        ):
            self._add(attrs["src"], "video", html_location=ctx["location"], css_selector=tag)
        elif tag == "script" and "ld+json" in attrs.get("type", "").lower():
            self._text_target = self.json_ld
            self.json_ld.append("")
        elif tag == "style":
            self._text_target = self.styles
            self.styles.append("")

        if style := attrs.get("style"):
            for match in _BG_DECL.finditer(style):
                for _, url in _CSS_URL.findall(match.group(0)):
                    self._add(
                        url,
                        "css_background",
                        html_location="css_background",
                        css_selector=self._selector(tag, attrs),
                        hero=ctx["hero"],
                    )

        if tag not in _VOID and tag != "svg":
            location = None
            if (
                tag == "header"
                or "banner" in attrs.get("role", "")
                or re.search(r"\b(site-)?header\b", ident)
            ):
                location = "header"
            elif tag == "nav" or "navigation" in attrs.get("role", ""):
                location = "nav"
            elif tag == "footer" or "contentinfo" in attrs.get("role", "") or re.search(r"\bfooter\b", ident):
                location = "footer"
            elif tag == "main":
                location = "main"
            hero = any(k in ident for k in self.hero_keywords)
            self.stack.append(
                {
                    "tag": tag,
                    "location": location,
                    "hero": hero,
                    "href": attrs.get("href") if tag == "a" else None,
                }
            )

    def handle_endtag(self, tag: str) -> None:
        if self._svg_depth:
            if tag == "svg":
                self._svg_depth -= 1
                if self._svg_depth == 0:
                    self._finish_svg()
            return
        if tag in ("script", "style"):
            self._text_target = None
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i]["tag"] == tag:
                del self.stack[i:]
                break

    def handle_data(self, data: str) -> None:
        if self._text_target is not None:
            self._text_target[-1] += data

    def _finish_svg(self) -> None:
        start = self._svg_start
        end = self.page.html.find(">", self._offset())
        info = self._svg_ctx
        self._svg_start, self._svg_ctx = None, {}
        if start is None or end < 0:
            return
        ctx, ident = info["ctx"], info["ident"]
        linked = self._linked_home(ctx["href"])
        # seuls les SVG inline en zone de logo : les icônes décoratives sont innombrables et inutiles ici
        if not (ctx["location"] in ("header", "nav") or linked or "logo" in ident):
            return
        markup = self.page.html[start : end + 1].encode("utf-8")
        self._svg_count += 1
        self.found.append(
            Candidate(
                url=f"{self.page.url.split('#')[0]}#inline-svg-{self._svg_count}",
                kind="svg_inline",
                document_id=self.page.document_id,
                page_url=self.page.url,
                html_location=ctx["location"],
                css_selector=self._selector("svg", info["attrs"]),
                alt=info["attrs"].get("aria-label") or None,
                linked_to_home=linked,
                inline_bytes=markup,
            )
        )

    # post-traitement --------------------------------------------------------------------------------

    def finish(self) -> list[Candidate]:
        for css in self.styles:
            for block in _FONT_FACE.findall(css):
                for _, url in _CSS_URL.findall(block):
                    self._add(url, "font", html_location="other", css_selector="@font-face")
            for match in _BG_DECL.finditer(_FONT_FACE.sub("", css)):
                for _, url in _CSS_URL.findall(match.group(0)):
                    self._add(url, "css_background", html_location="css_background", css_selector="<style>")
        licenses: dict[str, tuple[str | None, str | None]] = {}
        for raw in self.json_ld:
            try:
                data = json.loads(raw)
            except ValueError:
                continue
            for logo in _json_ld_logos(data):
                self._add(
                    logo, "img", html_location="json_ld", css_selector="json-ld:logo", json_ld_logo=True
                )
            for url, lic in _json_ld_licenses(data).items():
                licenses[urljoin(self.base_url, url)] = lic
        for candidate in self.found:
            if candidate.url in licenses:
                candidate.license, candidate.attribution = licenses[candidate.url]
        return self.found


def _decode_data_uri(uri: str) -> bytes | None:
    header, _, payload = uri.partition(",")
    if not header.startswith("data:image/"):
        return None
    try:
        return base64.b64decode(payload, validate=False) if ";base64" in header else unquote(payload).encode()
    except ValueError:
        return None


def _walk(data: Any):
    if isinstance(data, dict):
        yield data
        for value in data.values():
            yield from _walk(value)
    elif isinstance(data, list):
        for value in data:
            yield from _walk(value)


def _url_of(value: Any) -> str | None:
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        url = value.get("url") or value.get("contentUrl")
        return url if isinstance(url, str) else None
    return None


def _json_ld_logos(data: Any) -> list[str]:
    logos = []
    for node in _walk(data):
        for item in node.get("logo") if isinstance(node.get("logo"), list) else [node.get("logo")]:
            if url := _url_of(item):
                logos.append(url)
    return logos


def _name_of(value: Any) -> str | None:
    if isinstance(value, str):
        return value
    if isinstance(value, dict) and isinstance(value.get("name"), str):
        return value["name"]
    return None


def _json_ld_licenses(data: Any) -> dict[str, tuple[str | None, str | None]]:
    out = {}
    for node in _walk(data):
        if node.get("@type") != "ImageObject":
            continue
        url = _url_of(node.get("contentUrl")) or _url_of(node.get("url"))
        license_ = _url_of(node.get("license")) or _url_of(node.get("acquireLicensePage"))
        credit = (
            _name_of(node.get("creditText"))
            or _name_of(node.get("copyrightHolder"))
            or _name_of(node.get("author"))
        )
        if url and (license_ or credit):
            out[url] = (license_, credit)
    return out


def detect_candidates(page: AssetPage, cfg: dict[str, Any]) -> tuple[list[Candidate], list[str]]:
    """Candidats médias d'une page (fusionnés par URL) + URL des manifests à lire."""
    detector = _Detector(page, cfg["hero_class_keywords"], cfg["font_extensions"])
    detector.feed(page.html)
    detector.close()
    found = detector.finish()
    for url in page.font_urls:
        found.append(
            Candidate(
                url=url,
                kind="font",
                document_id=page.document_id,
                page_url=page.url,
                css_selector="@font-face (CSSOM)",
            )
        )
    merged: dict[str, Candidate] = {}
    for candidate in found:
        current = merged.get(candidate.url)
        if current is None:
            merged[candidate.url] = candidate
            continue
        # même URL vue plusieurs fois : on cumule les indices (ex. logo JSON-LD + <img> du header)
        current.json_ld_logo = current.json_ld_logo or candidate.json_ld_logo
        if current.html_location in ("other", "json_ld", "main", "meta_og") and candidate.html_location in (
            "header",
            "nav",
            "hero",
        ):
            current.html_location = candidate.html_location
            current.css_selector = candidate.css_selector
        current.alt = current.alt or candidate.alt
        current.linked_to_home = current.linked_to_home or candidate.linked_to_home
        current.hero = current.hero or candidate.hero
        current.license = current.license or candidate.license
        current.attribution = current.attribution or candidate.attribution
    return list(merged.values()), detector.manifests


_PRIORITY = {
    "favicon": 0,
    "touch_icon": 0,
    "svg_inline": 1,
    "og_image": 2,
    "font": 4,
    "css_background": 5,
    "video": 6,
}
_LOCATION_PRIORITY = {"header": 0, "nav": 0, "json_ld": 0, "hero": 1, "main": 2, "other": 3, "footer": 3}


def _priority(candidate: Candidate) -> tuple[int, int]:
    if candidate.json_ld_logo:
        return (0, 0)
    base = _PRIORITY.get(candidate.kind, 3)
    return (base, _LOCATION_PRIORITY.get(candidate.html_location, 3))


# --- analyse des fichiers ----------------------------------------------------------------------------


def _svg_dimension(value: str | None) -> int | None:
    if not value:
        return None
    match = _SVG_DIM.match(value)
    return round(float(match.group(1))) if match else None


def analyze_svg(data: bytes, max_colors: int) -> dict[str, Any]:
    """Lecture textuelle d'un SVG (jamais rendu ni parsé en XML : pas d'entités, pas de scripts)."""
    text = data[:200_000].decode("utf-8", errors="replace")
    tag = re.search(r"<svg\b[^>]*>", text, re.IGNORECASE | re.DOTALL)
    width = height = None
    if tag:
        attrs = dict(re.findall(r"([\w:-]+)\s*=\s*[\"']([^\"']*)[\"']", tag.group(0)))
        width, height = _svg_dimension(attrs.get("width")), _svg_dimension(attrs.get("height"))
        if (width is None or height is None) and (view_box := attrs.get("viewBox")):
            parts = re.split(r"[\s,]+", view_box.strip())
            if len(parts) == 4:
                with contextlib.suppress(ValueError):
                    width, height = round(float(parts[2])), round(float(parts[3]))
    counts: dict[str, int] = {}
    for value in _SVG_COLOR.findall(text):
        value = value.lower()
        if len(value) == 4:
            value = "#" + "".join(c * 2 for c in value[1:])
        counts[value] = counts.get(value, 0) + 1
    colors = sorted(counts, key=lambda c: (-counts[c], c))[:max_colors]
    return {
        "mime_type": "image/svg+xml",
        "format": "svg",
        "width": width,
        "height": height,
        "is_vector": True,
        "has_transparency": None,
        "dominant_colors": colors,
    }


def analyze_raster(data: bytes, max_colors: int, max_pixels: int) -> dict[str, Any]:
    """Image.open ne lit que l'en-tête : la taille est vérifiée AVANT tout décodage (bombe de
    décompression)."""
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(data)) as img:
            fmt = img.format
            width, height = img.size
            if width * height > max_pixels:
                raise Image.DecompressionBombError(f"{width}x{height} pixels")
            rgba = img.convert("RGBA")
    alpha_min, _ = rgba.getchannel("A").getextrema()
    has_alpha = alpha_min < 255
    thumb = rgba.copy()
    thumb.thumbnail((64, 64))
    raw = thumb.tobytes()
    pixels = [tuple(raw[i : i + 3]) for i in range(0, len(raw), 4) if raw[i + 3] >= 128]
    colors: list[str] = []
    if pixels:
        strip = Image.new("RGB", (len(pixels), 1))
        strip.putdata(pixels)
        quantized = strip.quantize(colors=max_colors, method=Image.Quantize.MEDIANCUT)
        palette = quantized.getpalette() or []
        for _, index in sorted(quantized.getcolors() or [], reverse=True)[:max_colors]:
            r, g, b = palette[index * 3 : index * 3 + 3]
            colors.append(f"#{r:02x}{g:02x}{b:02x}")
    return {
        "mime_type": Image.MIME.get(fmt or "", None),
        "format": (fmt or "").lower() or None,
        "width": width,
        "height": height,
        "is_vector": False,
        "has_transparency": has_alpha,
        "dominant_colors": colors,
    }


def _looks_like_svg(data: bytes, content_type: str | None, url: str) -> bool:
    if content_type and "svg" in content_type:
        return True
    head = data[:1024].lstrip().lower()
    return (
        head.startswith(b"<svg")
        or (head.startswith(b"<?xml") and b"<svg" in data[:4096].lower())
        or (urlsplit(url).path.lower().endswith(".svg") and b"<svg" in data[:4096].lower())
    )


# --- classement des logos ----------------------------------------------------------------------------


@dataclass
class _Asset:
    asset_id: str
    candidate: Candidate
    metadata: dict[str, Any]
    download_status: str
    skip_reason: str | None = None
    local_path: str | None = None
    asset_type: str = "other"
    duplicate_group_id: str | None = None
    reuse_status: str = "unknown"


class LogoRanker:
    ELIGIBLE = {"img", "svg_inline", "data_uri", "og_image"}

    def __init__(self, cfg: dict[str, Any]) -> None:
        self.cfg = cfg

    def _stem(self, candidate: Candidate) -> str:
        name = candidate.filename or ""
        stem = _norm(name.rsplit(".", 1)[0])
        tokens = [t for t in re.split(r"[-_.@\s]+", stem) if t]
        suffixes = set(self.cfg["filename_variant_suffixes"])
        return "-".join(t for t in tokens if t not in suffixes and not _SIZE_TOKEN.match(t))

    def score(self, asset: _Asset, entity_name: str | None) -> tuple[float, list[str]]:
        weights = self.cfg["weights"]
        c, meta = asset.candidate, asset.metadata
        reasons: list[str] = []
        haystack = _norm(" ".join(filter(None, [c.alt, c.filename, c.css_selector])))
        if c.html_location in ("header", "nav"):
            reasons.append("in_header")
        if c.linked_to_home:
            reasons.append("linked_to_home")
        if any(k in haystack for k in self.cfg["logo_keywords"]):
            reasons.append("logo_keyword")
        if entity_name:
            words = [w for w in re.split(r"\W+", _norm(entity_name)) if len(w) >= 3]
            text = _norm(" ".join(filter(None, [c.alt, c.filename])))
            if words and any(w in text for w in words):
                reasons.append("entity_name_match")
        if c.json_ld_logo:
            reasons.append("json_ld_logo")
        if meta.get("is_vector"):
            reasons.append("vector")
        if meta.get("has_transparency"):
            reasons.append("transparency")
        width, height = meta.get("width"), meta.get("height")
        if width and height:
            if self.cfg["ratio_min"] <= width / height <= self.cfg["ratio_max"]:
                reasons.append("plausible_ratio")
            if min(width, height) >= self.cfg["size_min_px"]:
                reasons.append("plausible_size")
            if (
                not meta.get("is_vector")
                and not meta.get("has_transparency")
                and max(width, height) > self.cfg["photo_max_px"]
            ):
                reasons.append("too_large_photo")
        if c.html_location == "footer":
            reasons.append("in_footer")
        if c.kind == "og_image":
            reasons.append("og_image")
        return round(sum(weights[r] for r in reasons), 3), reasons

    def rank(self, assets: list[_Asset], entity_name: str | None) -> list[LogoCandidate]:
        scored = []
        for asset in assets:
            if asset.candidate.kind not in self.ELIGIBLE:
                continue
            score, reasons = self.score(asset, entity_name)
            if score >= self.cfg["min_score"]:
                scored.append(LogoCandidate(asset.asset_id, score, reasons))
        # à score égal : l'asset téléchargé, puis l'ordre de détection (stable)
        status = {a.asset_id: a.download_status for a in assets}
        order = {a.asset_id: i for i, a in enumerate(assets)}
        scored.sort(key=lambda c: (-c.score, status[c.asset_id] != "downloaded", order[c.asset_id]))
        # un seul représentant par groupe de doublons
        seen_groups: set[str] = set()
        by_id = {a.asset_id: a for a in assets}
        unique = []
        for cand in scored:
            group = by_id[cand.asset_id].duplicate_group_id
            if group and group in seen_groups:
                continue
            if group:
                seen_groups.add(group)
            unique.append(cand)
        return unique

    def variants_of(self, primary: _Asset, assets: list[_Asset], ranked: list[LogoCandidate]) -> list[str]:
        """Variantes du logo principal : même nom de fichier aux suffixes près, ou même contenu."""
        stem = self._stem(primary.candidate)
        ranked_ids = {c.asset_id for c in ranked}
        out = []
        for asset in assets:
            if asset.asset_id == primary.asset_id or asset.candidate.kind not in self.ELIGIBLE:
                continue
            same_file = bool(stem) and self._stem(asset.candidate) == stem
            same_content = (
                primary.duplicate_group_id and asset.duplicate_group_id == primary.duplicate_group_id
            )
            if same_file or (same_content and asset.asset_id in ranked_ids):
                out.append(asset.asset_id)
        return out


# --- service -----------------------------------------------------------------------------------------


class AssetInventoryService:
    def __init__(
        self,
        *,
        paths: ProjectPaths,
        official_domains: set[str] | frozenset[str],
        client: httpx.AsyncClient,
        settings: Settings | None = None,
        guard: PolicyGuard | None = None,
        url_safety: UrlSafety | None = None,
        profile: str = "demo",
    ) -> None:
        self.paths = paths
        self.official_domains = {d.lower().removeprefix("www.") for d in official_domains}
        self.client = client
        self.settings = settings or get_settings()
        self.cfg: dict[str, Any] = self.settings.config["brand"]["assets"]
        self.ranker = LogoRanker(self.settings.config["brand"]["logo_ranker"])
        self.color_count: int = self.cfg["dominant_colors"]
        limits = self.settings.config["limits"]["profiles"][profile]
        self.max_per_page: int = limits["crawling"]["max_assets_per_page"]
        self.timeout: float = limits["crawling"]["request_timeout_seconds"]
        self.concurrency: int = limits["crawling"]["max_concurrency"]
        self.budget_bytes: int = int(limits["assets"]["max_download_mb"] * 1_000_000)
        http_cfg = self.settings.config["providers"]["http"]
        self.max_retries: int = http_cfg["max_retries"]
        self.user_agent: str = http_cfg["user_agent"]
        self.guard = guard or PolicyGuard()
        self.safety = url_safety or UrlSafety()
        self._spent = 0
        self._lock = asyncio.Lock()

    # réseau -----------------------------------------------------------------------------------------

    def _reuse_status(self, url: str, page_url: str) -> str:
        host = (urlsplit(url).hostname or urlsplit(page_url).hostname or "").lower().removeprefix("www.")
        official = any(host == d or host.endswith("." + d) for d in self.official_domains)
        return "owned_by_entity_presumed" if official else "unknown"

    async def _reserve(self, size: int) -> bool:
        async with self._lock:
            if self._spent + size > self.budget_bytes:
                return False
            self._spent += size
            return True

    async def _fetch(
        self, url: str, ctx: ProviderCallContext, max_bytes: int, allowed_types: list[str] | None = None
    ) -> tuple[bytes, str | None]:
        """GET borné : UrlSafety à chaque saut, taille plafonnée en streaming, retries sur erreurs
        transitoires seulement. Lève AppError (codes normalisés) ; `None` de contenu jamais renvoyé."""
        current = await self.safety.acheck(url)
        self.guard.authorize(ctx, TOOL, current)
        ctx.cost.check_budget(ctx.run_id)
        headers = {"User-Agent": self.user_agent}
        last: AppError | None = None
        for attempt in range(self.max_retries + 1):
            response_for_delay: httpx.Response | None = None
            try:
                target = current
                for _ in range(self.cfg["max_redirects"] + 1):
                    async with self.client.stream(
                        "GET", target, headers=headers, timeout=self.timeout, follow_redirects=False
                    ) as response:
                        if response.is_redirect and (location := response.headers.get("location")):
                            target = await self.safety.acheck(urljoin(target, location))
                            continue
                        response_for_delay = response
                        if response.status_code >= 400:
                            raise _status_error(response.status_code)
                        declared = response.headers.get("content-length")
                        if declared and declared.isdigit() and int(declared) > max_bytes:
                            raise _TooLarge(int(declared))
                        content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
                        if content_type and not any(
                            content_type.startswith(p)
                            for p in (allowed_types or self.cfg["allowed_content_types"])
                        ):
                            raise _NotMedia(content_type)
                        chunks, size = [], 0
                        async for chunk in response.aiter_bytes():
                            size += len(chunk)
                            if size > max_bytes:
                                raise _TooLarge(size)
                            chunks.append(chunk)
                        ctx.cost.record_provider(ctx.run_id, ctx.node_id, TOOL)
                        return b"".join(chunks), content_type or None
                raise AppError(ErrorCode.blocked_by_site, "trop de redirections", False, TOOL)
            except httpx.TimeoutException:
                last = AppError(ErrorCode.timeout, f"{TOOL} : délai dépassé ({self.timeout}s)", True, TOOL)
            except httpx.TransportError as exc:
                last = AppError(
                    ErrorCode.provider_error, f"{TOOL} : erreur réseau ({type(exc).__name__})", True, TOOL
                )
            except AppError as exc:
                last = exc
            if not last.retryable or attempt == self.max_retries:
                break
            await asyncio.sleep(_retry_delay(attempt, response_for_delay))
        assert last is not None
        raise last

    # pipeline ---------------------------------------------------------------------------------------

    async def _manifest_icons(
        self, manifest_url: str, page: AssetPage, ctx: ProviderCallContext, errors: list[dict[str, Any]]
    ) -> list[Candidate]:
        try:
            data, _ = await self._fetch(
                manifest_url, ctx, self.cfg["max_asset_bytes"], self.cfg["manifest_content_types"]
            )
            manifest = json.loads(data.decode("utf-8", errors="replace"))
        except (AppError, _Skip, ValueError) as exc:
            error = (
                exc.to_dict()
                if isinstance(exc, AppError)
                else {
                    "code": ErrorCode.provider_error.value,
                    "message": f"manifest illisible : {exc}",
                    "retryable": False,
                    "provider": TOOL,
                }
            )
            errors.append({**error, "url": manifest_url})
            return []
        icons = manifest.get("icons", []) if isinstance(manifest, dict) else []
        out = []
        for icon in icons[:10]:
            if isinstance(icon, dict) and isinstance(icon.get("src"), str):
                out.append(
                    Candidate(
                        url=urljoin(manifest_url, icon["src"]),
                        kind="touch_icon",
                        document_id=page.document_id,
                        page_url=page.url,
                        html_location="manifest",
                        css_selector="manifest:icons",
                    )
                )
        return out

    async def _process(
        self, candidate: Candidate, ctx: ProviderCallContext, errors: list[dict[str, Any]]
    ) -> _Asset:
        asset = _Asset(
            asset_id=new_id("asset"),
            candidate=candidate,
            metadata={},
            download_status="downloaded",
            reuse_status=self._reuse_status(candidate.url, candidate.page_url),
        )
        if candidate.kind == "video":
            asset.download_status, asset.skip_reason = (
                "referenced_only",
                "vidéo : référencée, non téléchargée",
            )
            return asset
        try:
            if candidate.inline_bytes is not None:
                data, content_type = candidate.inline_bytes, None
                if len(data) > self.cfg["max_asset_bytes"]:
                    raise _TooLarge(len(data))
                if not await self._reserve(len(data)):
                    raise _Budget()
            else:
                async with self._lock:
                    remaining = self.budget_bytes - self._spent
                if remaining <= 0:
                    raise _Budget()
                cap = min(self.cfg["max_asset_bytes"], remaining)
                try:
                    data, content_type = await self._fetch(candidate.url, ctx, cap)
                except _TooLarge:
                    # plafonné par le budget restant (et non par la taille max d'un fichier) : motif = budget
                    if cap < self.cfg["max_asset_bytes"]:
                        raise _Budget() from None
                    raise
                if not await self._reserve(len(data)):
                    raise _Budget()
        except _Skip as skip:
            asset.download_status, asset.skip_reason = "skipped", str(skip)
            return asset
        except AppError as exc:
            status = "skipped" if exc.code in (ErrorCode.policy_denied, ErrorCode.ssrf_blocked) else "failed"
            asset.download_status, asset.skip_reason = status, f"{exc.code.value} : {exc.message}"[:300]
            errors.append({**exc.to_dict(), "asset_id": asset.asset_id, "url": candidate.url})
            return asset

        digest = sha256_bytes(data)
        asset.metadata = {"file_size": len(data), "content_hash": f"sha256:{digest}", "dominant_colors": []}
        ext = ""
        try:
            if _looks_like_svg(data, content_type, candidate.url):
                asset.metadata |= analyze_svg(data, self.color_count)
                ext = ".svg"
            elif candidate.kind == "font" or urlsplit(candidate.url).path.lower().endswith(
                tuple(self.cfg["font_extensions"])
            ):
                ext = PurePosixPath(urlsplit(candidate.url).path).suffix.lower()
                asset.metadata |= {
                    "mime_type": content_type,
                    "format": ext.lstrip(".") or None,
                    "is_vector": True,
                }
            else:
                asset.metadata |= analyze_raster(data, self.color_count, self.cfg["max_image_pixels"])
                ext = "." + (asset.metadata["format"] or "bin")
        except (
            UnidentifiedImageError,
            Image.DecompressionBombError,
            Image.DecompressionBombWarning,
            OSError,
            ValueError,
        ) as exc:
            asset.metadata["mime_type"] = content_type
            asset.skip_reason = f"analyse impossible ({type(exc).__name__}) : fichier conservé"
            ext = ".bin"
        path = self.paths.assets / f"{digest}{ext}"
        if not path.exists():
            atomic_write_bytes(path, data)
        asset.local_path = self.paths.relative(path)
        return asset

    async def build(
        self, pages: list[AssetPage], ctx: ProviderCallContext, *, entity_name: str | None = None
    ) -> AssetInventoryResult:
        errors: list[dict[str, Any]] = []
        selected: list[Candidate] = []
        skipped: list[Candidate] = []
        seen_urls: set[str] = set()
        for page in pages:
            candidates, manifests = detect_candidates(page, self.cfg)
            for manifest_url in manifests[:1]:
                candidates.extend(await self._manifest_icons(manifest_url, page, ctx, errors))
            fresh = [c for c in candidates if c.url not in seen_urls]
            seen_urls.update(c.url for c in fresh)
            fresh.sort(key=_priority)
            selected.extend(fresh[: self.max_per_page])
            skipped.extend(fresh[self.max_per_page :])

        semaphore = asyncio.Semaphore(self.concurrency)

        async def run(candidate: Candidate) -> _Asset:
            async with semaphore:
                return await self._process(candidate, ctx, errors)

        assets = list(await asyncio.gather(*(run(c) for c in selected)))
        for candidate in skipped:
            assets.append(
                _Asset(
                    asset_id=new_id("asset"),
                    candidate=candidate,
                    metadata={},
                    download_status="skipped",
                    skip_reason=f"limite crawling.max_assets_per_page ({self.max_per_page})",
                    reuse_status=self._reuse_status(candidate.url, candidate.page_url),
                )
            )

        self._group_duplicates(assets)
        for asset in assets:
            asset.asset_type = self._base_type(asset)
        ranked = self.ranker.rank(assets, entity_name)
        by_id = {a.asset_id: a for a in assets}
        primary = by_id[ranked[0].asset_id] if ranked else None
        variants: list[str] = []
        if primary:
            primary.asset_type = "logo"
            variants = self.ranker.variants_of(primary, assets, ranked)
            for vid in variants:
                by_id[vid].asset_type = "logo_variant"

        inventory = {
            "schema_version": SCHEMA_VERSION,
            "project_id": self.paths.project_id,
            "assets": [self._to_schema(a) for a in assets],
            "coverage": self._coverage(assets),
        }
        problems = validate("asset-inventory", inventory)
        if problems:
            raise AppError(
                ErrorCode.schema_validation, "asset-inventory invalide : " + "; ".join(problems[:5])
            )
        top = ranked[: self.ranker.cfg["top_n"]]
        return AssetInventoryResult(
            inventory=inventory,
            logo_candidates=top,
            primary_logo_ref=primary.asset_id if primary else None,
            variant_refs=variants,
            favicon_ref=self._best_of(assets, "favicon", min_px=0),
            app_icon_candidate_ref=self._app_icon(assets, primary),
            logo_status=self._logo_status(primary),
            errors=errors,
        )

    # classement -------------------------------------------------------------------------------------

    @staticmethod
    def _group_duplicates(assets: list[_Asset]) -> None:
        groups: dict[str, list[_Asset]] = {}
        for asset in assets:
            if digest := asset.metadata.get("content_hash"):
                groups.setdefault(digest, []).append(asset)
        for digest, members in groups.items():
            if len(members) > 1:
                for member in members:
                    member.duplicate_group_id = "dup_" + digest.removeprefix("sha256:")[:16]

    def _base_type(self, asset: _Asset) -> str:
        kind, meta = asset.candidate.kind, asset.metadata
        direct = {
            "favicon": "favicon",
            "touch_icon": "touch_icon",
            "font": "font",
            "video": "video",
            "css_background": "background",
            "og_image": "photo",
        }
        if kind in direct:
            return direct[kind]
        width, height = meta.get("width"), meta.get("height")
        if width and height and max(width, height) <= self.cfg["icon_max_px"]:
            return "icon"
        if meta.get("is_vector"):
            return "illustration" if kind != "svg_inline" else "icon"
        if asset.candidate.hero or asset.candidate.html_location == "hero":
            return "photo"
        if meta.get("has_transparency"):
            return "illustration"
        if meta.get("format") in ("jpeg", "jpg", "webp", "avif", "mpo"):
            return "photo"
        return "other" if not meta.get("format") else "photo"

    def _usage(self, asset: _Asset) -> list[str]:
        if asset.reuse_status in ("restricted", "not_reusable"):
            return ["none"]
        meta, kind = asset.metadata, asset.asset_type
        width, height = meta.get("width") or 0, meta.get("height") or 0
        square = bool(width and height and 0.8 <= width / height <= 1.25)
        if kind == "logo":
            usage = ["header_logo"]
            if square and (meta.get("is_vector") or min(width, height) >= self.cfg["app_icon_min_px"]):
                usage.append("app_icon")
            return usage
        if kind == "logo_variant":
            return ["header_logo"]
        if kind == "touch_icon":
            return ["app_icon"] if min(width, height) >= self.cfg["touch_icon_min_px"] else ["none"]
        if kind == "photo":
            if width >= self.cfg["hero_min_width_px"]:
                return ["hero", "section_cover", "gallery"]
            return ["gallery", "content_illustration"] if width else ["none"]
        if kind == "background":
            return ["section_cover"] if width >= self.cfg["hero_min_width_px"] else ["none"]
        if kind == "illustration":
            return ["content_illustration"]
        return ["none"]

    @staticmethod
    def _labels(asset: _Asset) -> list[dict[str, Any]]:
        c = asset.candidate
        labels = []
        if c.alt:
            labels.append({"label": c.alt.strip()[:120], "method": "alt_text", "confidence": None})
        if c.filename and "logo" in _norm(c.filename):
            labels.append({"label": "logo", "method": "filename", "confidence": None})
        if c.json_ld_logo:
            labels.append({"label": "logo (JSON-LD)", "method": "html_context", "confidence": None})
        if c.html_location not in ("other", "json_ld"):
            labels.append(
                {"label": f"emplacement : {c.html_location}", "method": "html_context", "confidence": None}
            )
        return labels

    def _to_schema(self, asset: _Asset) -> dict[str, Any]:
        c, meta = asset.candidate, asset.metadata
        detected = {
            "mime_type": meta.get("mime_type"),
            "format": meta.get("format"),
            "width": meta.get("width"),
            "height": meta.get("height"),
            "file_size": meta.get("file_size"),
            "has_transparency": meta.get("has_transparency"),
            "is_vector": meta.get("is_vector"),
            "dominant_colors": meta.get("dominant_colors", []),
            "content_hash": meta.get("content_hash"),
            "perceptual_hash": None,
        }
        return {
            "asset_id": asset.asset_id,
            "source_document_id": c.document_id,
            "source_url": c.url,
            "local_path": asset.local_path,
            "download_status": asset.download_status,
            "skip_reason": asset.skip_reason,
            "asset_type": asset.asset_type,
            "detection_context": {
                "html_location": c.html_location,
                "css_selector": c.css_selector,
                "alt": c.alt,
                "filename": c.filename,
                "linked_to_home": c.linked_to_home,
            },
            "detected_metadata": detected,
            "semantic_labels": self._labels(asset),
            "duplicate_group_id": asset.duplicate_group_id,
            "quality_score": None,
            "reuse_status": asset.reuse_status,
            "attribution": c.attribution,
            "license": c.license,
            "recommended_usage": self._usage(asset),
        }

    @staticmethod
    def _coverage(assets: list[_Asset]) -> dict[str, Any]:
        downloaded = sum(a.download_status == "downloaded" for a in assets)
        reasons = sorted(
            {
                (a.skip_reason or "").split(" : ")[0]
                for a in assets
                if a.download_status != "downloaded" and a.skip_reason
            }
        )
        return {
            "assets_detected": len(assets),
            "assets_downloaded": downloaded,
            "assets_skipped": len(assets) - downloaded,
            "vision_calls": 0,
            "skip_reasons": reasons,
        }

    @staticmethod
    def _best_of(assets: list[_Asset], asset_type: str, *, min_px: int) -> str | None:
        options = [a for a in assets if a.asset_type == asset_type and a.download_status == "downloaded"]
        options = [
            a
            for a in options
            if min(a.metadata.get("width") or 0, a.metadata.get("height") or 0) >= min_px
            or a.metadata.get("is_vector")
        ]
        if not options:
            return None
        return max(
            options, key=lambda a: (a.metadata.get("width") or 0) * (a.metadata.get("height") or 0)
        ).asset_id

    def _app_icon(self, assets: list[_Asset], primary: _Asset | None) -> str | None:
        touch = self._best_of(assets, "touch_icon", min_px=self.cfg["touch_icon_min_px"])
        if touch:
            return touch
        if primary and "app_icon" in self._usage(primary):
            return primary.asset_id
        return None

    @staticmethod
    def _logo_status(primary: _Asset | None) -> str:
        if primary is None:
            return "not_found"
        meta = primary.metadata
        if primary.download_status != "downloaded":
            return "found_low_quality"
        if not meta.get("is_vector") and min(meta.get("width") or 0, meta.get("height") or 0) < 48:
            return "found_low_quality"
        return "found"


# --- raisons d'abandon (non erreurs) ----------------------------------------------------------------


class _Skip(Exception):
    pass


class _TooLarge(_Skip):
    def __init__(self, size: int) -> None:
        super().__init__(f"taille au-delà de la limite ({size} octets)")


class _NotMedia(_Skip):
    def __init__(self, content_type: str) -> None:
        super().__init__(f"type de contenu non média ({content_type})")


class _Budget(_Skip):
    def __init__(self) -> None:
        super().__init__("budget assets.max_download_mb atteint")


def _status_error(status: int) -> AppError:
    if status == 404:
        return AppError(ErrorCode.not_found, f"{TOOL} : HTTP 404", False, TOOL)
    if status == 429:
        return AppError(ErrorCode.rate_limited, f"{TOOL} : HTTP 429", True, TOOL)
    if status >= 500:
        return AppError(ErrorCode.provider_error, f"{TOOL} : HTTP {status}", True, TOOL)
    return AppError(ErrorCode.blocked_by_site, f"{TOOL} : HTTP {status}", False, TOOL)
