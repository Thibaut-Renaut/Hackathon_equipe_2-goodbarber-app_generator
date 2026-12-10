"""MechanicalExtractor — version minimale P04 (déterministe, sans IA, bibliothèque standard uniquement).

- Métadonnées Firecrawl (titre, description, Open Graph, langue) : la citation est la valeur telle qu'elle est
  stockée dans le fichier de métadonnées du document (structured_data_path), où elle est vérifiée.
- HTML : liens `tel:` / `mailto:` / réseaux sociaux, JSON-LD basique (name, telephone, email, address) ;
  la citation est l'extrait exact du balisage, retrouvé dans le HTML stocké.
- Médias : images du header (candidats logo), image Open Graph, premières images du contenu → asset-inventory
  (référencées seulement, pas téléchargées en P04).
P06 remplace ce module (extruct si ADR-019 validé, microdata, horaires/geo Schema.org, normalisation).
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from html.parser import HTMLParser
from typing import Any
from urllib.parse import unquote, urljoin, urlsplit

from app.core.ids import new_id
from app.services.fact_builder import FactBuilder, find_quote
from app.services.search_fusion import to_uri

SOCIAL_HOSTS = {
    "facebook.com": "facebook",
    "instagram.com": "instagram",
    "linkedin.com": "linkedin",
    "x.com": "x",
    "twitter.com": "x",
    "tiktok.com": "tiktok",
    "youtube.com": "youtube",
    "wa.me": "whatsapp",
}
_HEADER_HINT = re.compile(r"header|masthead|navbar|top-bar|topbar|site-head", re.I)
_LOGO_HINT = re.compile(r"logo|brand|marque", re.I)
_VOID = frozenset(
    {
        "area",
        "base",
        "br",
        "col",
        "embed",
        "hr",
        "img",
        "input",
        "link",
        "meta",
        "param",
        "source",
        "track",
        "wbr",
    }
)


@dataclass
class _Img:
    src: str
    alt: str | None
    in_header: bool
    raw: str
    hint: str


@dataclass
class _Collector(HTMLParser):
    anchors: list[tuple[str, str]] = field(default_factory=list)  # (href, balise brute)
    images: list[_Img] = field(default_factory=list)
    ld_json: list[str] = field(default_factory=list)
    _stack: list[tuple[str, bool]] = field(default_factory=list)  # (balise ouverte, est un header)
    _in_ld: bool = False

    def __post_init__(self) -> None:
        super().__init__(convert_charrefs=True)

    def _in_header(self) -> bool:
        return any(is_header for _tag, is_header in self._stack)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: v or "" for k, v in attrs}
        raw = self.get_starttag_text() or ""
        is_header = tag == "header" or bool(_HEADER_HINT.search(f"{a.get('id', '')} {a.get('class', '')}"))
        if tag not in _VOID:
            self._stack.append((tag, is_header and tag in ("header", "div", "nav", "section")))
        if tag == "a" and a.get("href"):
            self.anchors.append((a["href"].strip(), raw))
        elif tag == "img":
            src = a.get("src") or a.get("data-src") or ""
            if src and not src.startswith("data:"):
                hint = f"{a.get('class', '')} {a.get('id', '')} {a.get('alt', '')} {src}"
                self.images.append(_Img(src, a.get("alt") or None, self._in_header() or is_header, raw, hint))
        elif tag == "script" and a.get("type", "").lower() == "application/ld+json":
            self._in_ld = True
            self.ld_json.append("")

    def handle_endtag(self, tag: str) -> None:
        if tag == "script":
            self._in_ld = False
        # Ferme jusqu'à la balise correspondante (tolère le HTML mal fermé) ; balise orpheline ignorée.
        for depth in range(len(self._stack) - 1, -1, -1):
            if self._stack[depth][0] == tag:
                del self._stack[depth:]
                break

    def handle_data(self, data: str) -> None:
        if self._in_ld and self.ld_json:
            self.ld_json[-1] += data


@dataclass
class MechanicalResult:
    facts: list[dict[str, Any]]
    assets: list[dict[str, Any]]
    warnings: list[str]


def _as_list(value: Any) -> list[Any]:
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


def _ld_items(raw: str) -> list[dict[str, Any]]:
    try:
        data = json.loads(raw)
    except ValueError:
        return []
    items = data if isinstance(data, list) else [data]
    out: list[dict[str, Any]] = []
    for item in items:
        if isinstance(item, dict):
            out.append(item)
            out.extend(x for x in item.get("@graph", []) if isinstance(x, dict))
    return out


def _json_quote(html: str, key: str, value: str) -> tuple[str, tuple[int, int] | None]:
    """Extrait exact `"key": "value"` dans le HTML (espaces libres), sinon la valeur seule."""
    pattern = re.compile(r'"' + re.escape(key) + r'"\s*:\s*"' + re.escape(value) + r'"')
    match = pattern.search(html)
    if match:
        return match.group(0), match.span()
    found = find_quote(value, html)
    return value, found


def extract(
    *,
    document: dict[str, Any],
    html: str,
    metadata_file_text: str,
    metadata: dict[str, Any],
    builder: FactBuilder,
    max_assets: int,
    is_home: bool = True,
) -> MechanicalResult:
    facts: list[dict[str, Any]] = []
    warnings: list[str] = []
    base_url = document.get("final_url") or document["url"]

    def meta_fact(family: str, predicate: str, key: str, value_type: str = "text") -> None:
        value = metadata.get(key)
        if not isinstance(value, str) or not value.strip():
            return
        offsets = find_quote(value, metadata_file_text)
        method = "opengraph" if key.startswith(("og:", "og", "twitter:")) else "html"
        facts.append(
            builder.observed(
                document=document,
                family=family,
                predicate=predicate,
                value=value.strip(),
                value_type=value_type,
                quote=value.strip(),
                offsets=offsets,
                method=method,
                language=document.get("language"),
                notes=[f"métadonnée « {key} » (fichier de métadonnées du document)"],
            )
        )

    if is_home:  # métadonnées de l'accueil = identité du site ; ailleurs = titre de page
        meta_fact("identity", "website_title", "title")
        meta_fact("identity", "site_name", "og:site_name")
        meta_fact("positioning", "meta_description", "description")
        meta_fact("positioning", "og_description", "og:description")
        meta_fact("languages", "website_language", "language")
    else:
        meta_fact("content", "page_title", "title")

    collector = _Collector()
    try:
        collector.feed(html)
        collector.close()
    except Exception as exc:  # HTML très malformé : on garde ce qui a été lu
        warnings.append(f"HTML partiellement analysé ({type(exc).__name__})")

    seen: set[tuple[str, str]] = set()
    for href, raw in collector.anchors:
        lowered = href.lower()
        offsets = find_quote(raw, html)
        if lowered.startswith("tel:"):
            value = unquote(href[4:]).strip()
            key = ("phone", value)
            if value and key not in seen:
                seen.add(key)
                facts.append(
                    builder.observed(
                        document=document,
                        family="contact",
                        predicate="phone",
                        value=value,
                        value_type="phone",
                        quote=raw,
                        offsets=offsets,
                        method="html",
                    )
                )
        elif lowered.startswith("mailto:"):
            value = unquote(href[7:]).split("?")[0].strip()
            key = ("email", value)
            if value and key not in seen:
                seen.add(key)
                facts.append(
                    builder.observed(
                        document=document,
                        family="contact",
                        predicate="email",
                        value=value,
                        value_type="email",
                        quote=raw,
                        offsets=offsets,
                        method="html",
                        sensitivity="public",
                    )
                )
        elif lowered.startswith(("http://", "https://")):
            host = (urlsplit(href).hostname or "").lower().removeprefix("www.").removeprefix("m.")
            network = SOCIAL_HOSTS.get(host)
            key = ("social", href.rstrip("/"))
            if network and key not in seen:
                seen.add(key)
                facts.append(
                    builder.observed(
                        document=document,
                        family="digital_presence",
                        predicate=f"social_profile_{network}",
                        value=href,
                        value_type="url",
                        quote=raw,
                        offsets=offsets,
                        method="html",
                    )
                )

    for raw_ld in collector.ld_json:
        for item in _ld_items(raw_ld):
            for key, family, predicate, value_type in (
                ("name", "identity", "legal_or_brand_name", "text"),
                ("telephone", "contact", "phone", "phone"),
                ("email", "contact", "email", "email"),
            ):
                value = item.get(key)
                if isinstance(value, str) and value.strip() and (predicate, value.strip()) not in seen:
                    seen.add((predicate, value.strip()))
                    quote, offsets = _json_quote(html, key, value)
                    facts.append(
                        builder.observed(
                            document=document,
                            family=family,
                            predicate=predicate,
                            value=value.strip(),
                            value_type=value_type,
                            quote=quote,
                            offsets=offsets,
                            method="json_ld",
                        )
                    )
            for url_value in _as_list(item.get("sameAs")):  # profils déclarés par le site lui-même
                host = (urlsplit(url_value).hostname or "").lower().removeprefix("www.")
                network = SOCIAL_HOSTS.get(host)
                if network and ("social", url_value.rstrip("/")) not in seen:
                    seen.add(("social", url_value.rstrip("/")))
                    facts.append(
                        builder.observed(
                            document=document,
                            family="digital_presence",
                            predicate=f"social_profile_{network}",
                            value=url_value,
                            value_type="url",
                            quote=url_value,
                            offsets=find_quote(url_value, html),
                            method="json_ld",
                        )
                    )
            for spec in _as_list(item.get("openingHoursSpecification")):
                if not isinstance(spec, dict) or not spec.get("opens") or not spec.get("closes"):
                    continue
                raw_days = _as_list(spec.get("dayOfWeek"))
                days = [d.rsplit("/", 1)[-1] for d in raw_days if isinstance(d, str)]
                text = f"{', '.join(days)} {spec['opens']}-{spec['closes']}"
                quote, offsets = _json_quote(html, "opens", str(spec["opens"]))
                facts.append(
                    builder.observed(
                        document=document,
                        family="opening_hours",
                        predicate="opening_hours",
                        value=text,
                        value_type="text",
                        quote=quote,
                        offsets=offsets,
                        method="json_ld",
                        valid_from=spec.get("validFrom"),
                        valid_to=spec.get("validThrough"),
                        notes=["openingHoursSpecification (JSON-LD)"],
                    )
                )
            geo = item.get("geo")
            if isinstance(geo, dict) and geo.get("latitude") and geo.get("longitude"):
                lat = str(geo["latitude"])
                offsets = find_quote(lat, html)
                facts.append(
                    builder.observed(
                        document=document,
                        family="locations",
                        predicate="geo",
                        value=f"{geo['latitude']},{geo['longitude']}",
                        value_type="geo",
                        quote=lat,
                        offsets=offsets,
                        method="json_ld",
                    )
                )
            address = item.get("address")
            if isinstance(address, dict):
                parts = [address.get(k) for k in ("streetAddress", "postalCode", "addressLocality")]
                street = address.get("streetAddress")
                if isinstance(street, str) and street.strip():
                    quote, offsets = _json_quote(html, "streetAddress", street)
                    formatted = ", ".join(p.strip() for p in parts if isinstance(p, str) and p.strip())
                    facts.append(
                        builder.observed(
                            document=document,
                            family="locations",
                            predicate="address",
                            value=formatted,
                            value_type="address",
                            quote=quote,
                            offsets=offsets,
                            method="json_ld",
                        )
                    )

    assets = _assets(document, collector.images, metadata, base_url, max_assets)
    unverified = sum(not f["evidence"][0]["quote_verified"] for f in facts)
    if unverified:
        warnings.append(f"{unverified} fait(s) mécanique(s) sans citation retrouvée : écartés")
    return MechanicalResult([f for f in facts if f["evidence"][0]["quote_verified"]], assets, warnings)


def _asset(
    document: dict[str, Any], url: str, asset_type: str, location: str, alt: str | None, usage: list[str]
) -> dict[str, Any]:
    filename = urlsplit(url).path.rsplit("/", 1)[-1] or None
    return {
        "asset_id": new_id("asset"),
        "source_document_id": document["document_id"],
        "source_url": url,
        "local_path": None,
        "download_status": "referenced_only",
        "skip_reason": "P04 : médias référencés, téléchargement en P07",
        "asset_type": asset_type,
        "detection_context": {
            "html_location": location,
            "css_selector": None,
            "alt": alt,
            "filename": filename,
            "linked_to_home": None,
        },
        "detected_metadata": {
            "mime_type": None,
            "format": None,
            "width": None,
            "height": None,
            "file_size": None,
            "has_transparency": None,
            "is_vector": None,
            "dominant_colors": [],
            "content_hash": None,
            "perceptual_hash": None,
        },
        "semantic_labels": [{"label": asset_type, "method": "html_context", "confidence": None}],
        "duplicate_group_id": None,
        "quality_score": None,
        # Médias trouvés sur le site officiel de l'entité : réutilisation présumée (signalée dans le rapport).
        "reuse_status": "owned_by_entity_presumed",
        "attribution": None,
        "license": None,
        "recommended_usage": usage,
    }


def _assets(
    document: dict[str, Any], images: list[_Img], metadata: dict[str, Any], base_url: str, max_assets: int
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    header_logo_done = False
    for img in images:
        url = to_uri(urljoin(base_url, img.src))  # src avec accents, espaces ou {…} : format uri valide
        if url in seen or not url.startswith(("http://", "https://")):
            continue
        seen.add(url)
        if img.in_header and not header_logo_done:  # première image du header = candidat logo (P07 classe)
            header_logo_done = True
            out.append(_asset(document, url, "logo", "header", img.alt, ["header_logo", "app_icon"]))
        elif img.in_header:
            out.append(
                _asset(
                    document,
                    url,
                    "logo_variant" if _LOGO_HINT.search(img.hint) else "icon",
                    "header",
                    img.alt,
                    ["none"],
                )
            )
        else:
            out.append(_asset(document, url, "photo", "main", img.alt, ["content_illustration"]))
        if len(out) >= max_assets:
            break
    og = metadata.get("og:image") or metadata.get("ogImage")
    if isinstance(og, str) and og.startswith(("http://", "https://")) and og not in seen:
        out.append(_asset(document, to_uri(og), "photo", "meta_og", metadata.get("og:image:alt"), ["hero"]))
    return out
