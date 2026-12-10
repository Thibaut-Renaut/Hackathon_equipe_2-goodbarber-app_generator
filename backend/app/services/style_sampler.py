"""ComputedStyleSampler : mesure la charte réellement affichée (ADR-020) et en déduit des design tokens
sourcés.

1. `sample` : rend chaque page clé en mobile (390×844) et desktop (1440×900) via le BrowserRenderer (P03a :
   SSRF, policy, bandeaux de consentement masqués sans clic), relève getComputedStyle, les polices chargées,
   les états hover/focus de 1–2 boutons et le CSSOM (@media, @font-face). Le brut est sauvegardé dans
   data/projects/<id>/styles/ (jamais supprimé).
2. `derive_design_tokens` : agrège les mesures en tokens `brand-design.design_tokens` (couleurs regroupées
   par ΔE et pondérées par la surface, rôles CANDIDATS, typographie, rayons, ombres, espacements,
   breakpoints). Chaque token est `browser_computed` (ou `css_declared` pour les @media) et cite les
   documents mesurés. Aucune valeur n'est inventée : ce qui manque part dans `missing_items`.

Le choix final des rôles (primary, accent…) et le thème mobile relèvent de l'agent brand (non fait ici).
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urljoin, urlsplit

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.providers.base import BrowserRenderer, PageProbe, ProviderCallContext, RenderResult
from app.services.color import cluster_colors, delta_e, parse_css_color
from app.storage.files import ProjectPaths, atomic_write_json

VIEWPORTS = ("mobile", "desktop")

_PROPS_JS = """
(el, props) => { const cs = getComputedStyle(el); const out = {};
  for (const p of props) out[p] = cs.getPropertyValue(p).trim(); return out; }
"""

_CSSOM_JS = r"""
() => {
  const media = {}; const faces = []; let unreadable = 0; let sheets = 0;
  const clean = (v) => (v || '').trim().replace(/^["']|["']$/g, '');
  const walk = (rules, base) => {
    for (const r of rules) {
      if (r.type === CSSRule.MEDIA_RULE) {
        const q = (r.conditionText || r.media.mediaText || '').trim();
        if (q) media[q] = (media[q] || 0) + 1;
        walk(r.cssRules, base);
      } else if (r.type === CSSRule.FONT_FACE_RULE) {
        if (faces.length < 60) faces.push({ family: clean(r.style.getPropertyValue('font-family')),
          src: r.style.getPropertyValue('src'), weight: r.style.getPropertyValue('font-weight'), base });
      } else if (r.type === CSSRule.IMPORT_RULE && r.styleSheet) {
        try { walk(r.styleSheet.cssRules, r.styleSheet.href || base); } catch (e) { unreadable += 1; }
      } else if (r.cssRules) {
        walk(r.cssRules, base);
      }
    }
  };
  for (const s of document.styleSheets) {
    sheets += 1;
    try { walk(s.cssRules, s.href || location.href); } catch (e) { unreadable += 1; }
  }
  const links = Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]')).map(l => l.href);
  return { media, font_faces: faces, sheets, unreadable_sheets: unreadable,
           stylesheet_links: links.slice(0, 60) };
}
"""

_URL_IN_SRC = re.compile(r"url\(\s*(['\"]?)(.*?)\1\s*\)")
_WIDTH_QUERY = re.compile(r"(min|max)-width\s*:\s*([\d.]+)(px|em|rem)|width\s*[<>]=?\s*([\d.]+)(px|em|rem)")
_PX = re.compile(r"^(-?[\d.]+)px$")


@dataclass
class SamplePage:
    """Page clé à mesurer : URL et document source (doc_*) qui servira de preuve aux tokens."""

    url: str
    document_id: str


@dataclass
class PageMeasure:
    document_id: str
    url: str
    final_url: str
    viewport: str
    computed_styles: dict[str, Any]
    loaded_fonts: list[dict[str, str]]
    screenshot_paths: list[str]
    hidden_overlays: list[str]
    states: list[dict[str, Any]] = field(default_factory=list)
    cssom: dict[str, Any] = field(default_factory=dict)
    probe_errors: dict[str, str] = field(default_factory=dict)


@dataclass
class StyleSample:
    measures: list[PageMeasure]
    errors: list[dict[str, Any]]  # agent-result.errors[] + document_id/viewport
    raw_paths: dict[
        str, str
    ]  # document_id -> chemin relatif au projet (source-document.computed_styles_path)

    @property
    def pages_sampled(self) -> int:
        return len({m.document_id for m in self.measures})

    @property
    def elements_measured(self) -> int:
        return sum(e.get("count", 0) for m in self.measures for e in m.computed_styles.values())

    @property
    def screenshot_paths(self) -> dict[str, list[str]]:
        out: dict[str, list[str]] = defaultdict(list)
        for m in self.measures:
            out[m.document_id].extend(m.screenshot_paths)
        return dict(out)


@dataclass
class DesignTokensResult:
    design_tokens: dict[str, Any]  # forme brand-design.design_tokens
    corner_style: str  # enum brand-design.mobile_theme.corner_style
    missing_items: list[str]
    font_files: list[dict[str, str]]  # {family, url, font_source} : à passer à l'inventaire médias
    states: list[dict[str, Any]]  # hover/focus mesurés (pour l'agent brand et le Studio)
    unparsed_values: int  # valeurs de couleur illisibles (lab(), color(display-p3)…), non converties


class ComputedStyleSampler:
    def __init__(
        self,
        renderer: BrowserRenderer,
        *,
        paths: ProjectPaths,
        settings: Settings | None = None,
        profile: str = "demo",
    ) -> None:
        self.renderer = renderer
        self.paths = paths
        self.settings = settings or get_settings()
        self.cfg: dict[str, Any] = self.settings.config["brand"]
        self.max_pages: int = self.settings.config["limits"]["profiles"][profile]["crawling"][
            "playwright_pages"
        ]
        base_selectors: list[str] = self.settings.config["providers"]["browser"]["style_selectors"]
        extra = [s for s in self.cfg["extra_selectors"]["selectors"] if s not in base_selectors]
        self.selectors = base_selectors + extra

    # --- mesure ---------------------------------------------------------------------------------------

    def _states_probe(self) -> PageProbe:
        cfg = self.cfg["states"]

        async def probe(page: Any) -> list[dict[str, Any]]:
            results: list[dict[str, Any]] = []
            props, wait, timeout = cfg["properties"], cfg["transition_wait_ms"], cfg["action_timeout_ms"]
            for selector in cfg["selectors"]:
                if len(results) >= cfg["max_elements"]:
                    break
                locator = page.locator(selector)
                for index in range(min(await locator.count(), 5)):
                    element = locator.nth(index)
                    try:
                        if not await element.is_visible():
                            continue
                        base = await element.evaluate(_PROPS_JS, props)
                        await element.hover(timeout=timeout)
                        await page.wait_for_timeout(wait)
                        hover = await element.evaluate(_PROPS_JS, props)
                        await page.mouse.move(0, 0)
                        await element.focus(timeout=timeout)
                        await page.wait_for_timeout(wait)
                        focus = await element.evaluate(_PROPS_JS, props)
                        await element.evaluate("e => e.blur()")
                    except Exception:  # élément détaché, recouvert… : on essaie le suivant
                        continue
                    results.append(
                        {
                            "selector": selector,
                            "index": index,
                            "base": base,
                            "hover": hover,
                            "focus": focus,
                            "hover_changed": sorted(p for p in props if hover.get(p) != base.get(p)),
                            "focus_changed": sorted(p for p in props if focus.get(p) != base.get(p)),
                        }
                    )
                    break
            return results

        return probe

    @staticmethod
    async def _cssom_probe(page: Any) -> dict[str, Any]:
        return await page.evaluate(_CSSOM_JS)

    async def sample(self, pages: list[SamplePage], ctx: ProviderCallContext) -> StyleSample:
        """Mesure jusqu'à `crawling.playwright_pages` pages (ordre = priorité donnée par l'appelant).
        Une page en échec (SSRF, policy, HTTP 4xx, délai) est consignée dans `errors` sans arrêter les autres.
        """
        measures: list[PageMeasure] = []
        errors: list[dict[str, Any]] = []
        raw_paths: dict[str, str] = {}
        for page in pages[: self.max_pages]:
            page_measures: list[PageMeasure] = []
            for viewport in VIEWPORTS:
                # états et CSSOM ne dépendent pas du viewport pour l'essentiel : mesurés une fois (desktop)
                probes = (
                    {"states": self._states_probe(), "cssom": self._cssom_probe}
                    if viewport == "desktop"
                    else {}
                )
                try:
                    result = await self.renderer.render(
                        page.url, ctx=ctx, viewport=viewport, computed_styles=self.selectors, probes=probes
                    )
                except AppError as exc:
                    errors.append({**exc.to_dict(), "document_id": page.document_id, "viewport": viewport})
                    continue
                page_measures.append(self._measure(page, result))
            if page_measures:
                measures.extend(page_measures)
                raw_paths[page.document_id] = self._save_raw(page, page_measures, ctx)
        return StyleSample(measures=measures, errors=errors, raw_paths=raw_paths)

    @staticmethod
    def _measure(page: SamplePage, result: RenderResult) -> PageMeasure:
        probes = result.probes or {}
        probe_errors = {
            name: value["error"]
            for name, value in probes.items()
            if isinstance(value, dict) and "error" in value
        }
        states = probes.get("states")
        cssom = probes.get("cssom")
        return PageMeasure(
            document_id=page.document_id,
            url=page.url,
            final_url=result.final_url,
            viewport=result.viewport,
            computed_styles=result.computed_styles,
            loaded_fonts=result.loaded_fonts,
            screenshot_paths=result.screenshot_paths,
            hidden_overlays=result.hidden_overlays,
            states=states if isinstance(states, list) else [],
            cssom=cssom if isinstance(cssom, dict) and "error" not in cssom else {},
            probe_errors=probe_errors,
        )

    def _save_raw(self, page: SamplePage, measures: list[PageMeasure], ctx: ProviderCallContext) -> str:
        path = self.paths.styles / f"{page.document_id}_{ctx.run_id}.json"
        atomic_write_json(
            path,
            {
                "document_id": page.document_id,
                "url": page.url,
                "run_id": ctx.run_id,
                "measures": [m.__dict__ for m in measures],
            },
        )
        return self.paths.relative(path)

    # --- tokens ---------------------------------------------------------------------------------------

    def derive_design_tokens(
        self, sample: StyleSample, *, font_asset_ids: dict[str, str] | None = None
    ) -> DesignTokensResult:
        """`font_asset_ids` : URL de fichier de police -> asset_id de l'inventaire (`font_asset_ref`)."""
        builder = _TokenBuilder(self.cfg, sample, font_asset_ids or {})
        return builder.build()


# --- agrégation ---------------------------------------------------------------------------------------


def _first_present(styles: dict[str, Any], selectors: list[str]) -> str | None:
    return next((s for s in selectors if s in styles), None)


def _split_stack(stack: str) -> list[str]:
    return [f.strip().strip("'\"") for f in stack.split(",") if f.strip()]


def _host_matches(host: str, reference: str) -> bool:
    host, reference = host.lower().removeprefix("www."), reference.lower().removeprefix("www.")
    return host == reference or host.endswith("." + reference) or reference.endswith("." + host)


def corner_style(radius: str | None, cfg: dict[str, Any]) -> str:
    """Rayon calculé d'un bouton -> enum mobile_theme.corner_style."""
    if not radius:
        return "unknown"
    first = radius.split()[0]
    if first.endswith("%"):
        return "pill" if float(first[:-1]) >= 25 else "rounded"
    match = _PX.match(first)
    if not match:
        return "unknown"
    px = float(match.group(1))
    if px <= cfg["square_max_px"]:
        return "square"
    if px <= cfg["slightly_rounded_max_px"]:
        return "slightly_rounded"
    return "pill" if px >= cfg["pill_min_px"] else "rounded"


class _TokenBuilder:
    def __init__(self, cfg: dict[str, Any], sample: StyleSample, font_asset_ids: dict[str, str]) -> None:
        self.cfg = cfg
        self.sample = sample
        self.font_asset_ids = font_asset_ids
        self.missing: list[str] = []
        self.unparsed = 0
        self.min_alpha = cfg["colors"]["min_alpha"]

    # couleurs ---------------------------------------------------------------------------------------

    def _color_observations(
        self, sources: list[list[str]], *, first_only: bool
    ) -> tuple[dict[str, float], dict[str, set[str]], dict[str, set[str]], Counter[str]]:
        """Couleurs relevées sur les (sélecteur, propriété) donnés : surface, documents, éléments, nb de
        mesures. `first_only` : par mesure, seul le premier sélecteur présent compte (ordre de priorité)."""
        weights: dict[str, float] = defaultdict(float)
        docs: dict[str, set[str]] = defaultdict(set)
        elements: dict[str, set[str]] = defaultdict(set)
        seen: Counter[str] = Counter()
        for measure in self.sample.measures:
            styles = measure.computed_styles
            for selector, prop in sources:
                entry = styles.get(selector)
                if not entry or prop not in entry.get("variants", {}):
                    continue
                if prop == "border-color" and entry["values"].get("border-width", "0px") in ("0px", ""):
                    continue
                found = False
                for value, area in entry["variants"][prop].items():
                    color = parse_css_color(value)
                    if color is None:
                        self.unparsed += 1
                        continue
                    if color.a < self.min_alpha:
                        continue
                    weights[color.hex] += area
                    docs[color.hex].add(measure.document_id)
                    elements[color.hex].add(selector)
                    seen[color.hex] += 1
                    found = True
                if found and first_only:
                    break
        return weights, docs, elements, seen

    def _colors(self) -> list[dict[str, Any]]:
        ccfg = self.cfg["colors"]
        tokens: list[dict[str, Any]] = []
        role_values: list[str] = []
        for role, sources in self.cfg["roles"]["colors"].items():
            weights, docs, elements, seen = self._color_observations(sources, first_only=True)
            clusters = cluster_colors(weights.items(), ccfg["delta_e_merge"])
            if not clusters:
                if role in ("background", "text", "header_bg", "button_bg"):
                    self.missing.append(f"couleur « {role} » non mesurée (élément absent ou transparent)")
                continue
            kept = [clusters[0]] + [
                c for c in clusters[1:2] if c.weight >= ccfg["second_color_min_share"] * clusters[0].weight
            ]
            for rank, cluster in enumerate(kept, start=1):
                members = cluster.members
                tokens.append(
                    {
                        "token": f"color.{role}" + (f".{rank}" if rank > 1 else ""),
                        "value": cluster.representative,
                        "role": role,
                        "observation_type": "browser_computed",
                        "observed_on": sorted(set().union(*(elements[h] for h in members))),
                        "occurrences": sum(seen[h] for h in members),
                        "source_refs": sorted(set().union(*(docs[h] for h in members))),
                    }
                )
                role_values.append(cluster.representative)

        tokens.extend(self._unassigned_colors(role_values))
        tokens.extend(self._state_colors())
        return tokens

    def _unassigned_colors(self, role_values: list[str]) -> list[dict[str, Any]]:
        ccfg = self.cfg["colors"]
        weights, docs, elements, seen = self._color_observations(
            self.cfg["roles"]["unassigned_color_sources"], first_only=False
        )
        total = sum(e.get("area", 0) for m in self.sample.measures for e in m.computed_styles.values()) or 1
        tokens = []
        for cluster in cluster_colors(weights.items(), ccfg["delta_e_merge"]):
            if len(tokens) >= ccfg["max_unassigned_colors"]:
                break
            if cluster.weight / total < ccfg["unassigned_min_area_share"]:
                continue
            if any(delta_e(cluster.representative, v) < ccfg["delta_e_merge"] for v in role_values):
                continue  # déjà couverte par un rôle
            tokens.append(
                {
                    "token": f"color.unassigned.{len(tokens) + 1}",
                    "value": cluster.representative,
                    "role": "unknown",
                    "observation_type": "browser_computed",
                    "observed_on": sorted(set().union(*(elements[h] for h in cluster.members))),
                    "occurrences": sum(seen[h] for h in cluster.members),
                    "source_refs": sorted(set().union(*(docs[h] for h in cluster.members))),
                }
            )
        return tokens

    def _state_colors(self) -> list[dict[str, Any]]:
        """Couleurs des boutons au survol / focus quand elles diffèrent de l'état de repos."""
        button_selectors = set(self.cfg["roles"]["typography"]["button"]) | {
            s for s, _ in self.cfg["roles"]["colors"]["button_bg"]
        }
        found: dict[tuple[str, str], dict[str, Any]] = {}
        for measure in self.sample.measures:
            for state in measure.states:
                if state["selector"] not in button_selectors:
                    continue
                for state_name in ("hover", "focus"):
                    for prop, role in (("background-color", "button_bg"), ("color", "button_text")):
                        if prop not in state[f"{state_name}_changed"]:
                            continue
                        color = parse_css_color(state[state_name][prop])
                        if color is None or color.a < self.min_alpha:
                            continue
                        key = (state_name, role)
                        token = found.setdefault(
                            key,
                            {
                                "token": f"color.{role}.{state_name}",
                                "value": color.hex,
                                "role": role,
                                "observation_type": "browser_computed",
                                "observed_on": [],
                                "occurrences": 0,
                                "source_refs": [],
                            },
                        )
                        element = f"{state['selector']}:{state_name}"
                        if element not in token["observed_on"]:
                            token["observed_on"].append(element)
                        if measure.document_id not in token["source_refs"]:
                            token["source_refs"].append(measure.document_id)
                        token["occurrences"] += 1
        if not any(m.states for m in self.sample.measures):
            self.missing.append("états hover/focus non mesurés (aucun bouton visible)")
        return list(found.values())

    # typographie ------------------------------------------------------------------------------------

    def _font_index(self) -> tuple[set[str], dict[str, list[dict[str, str]]], list[str]]:
        loaded: set[str] = set()
        faces: dict[str, list[dict[str, str]]] = defaultdict(list)
        links: list[str] = []
        for measure in self.sample.measures:
            loaded.update(f["family"].lower() for f in measure.loaded_fonts)
            for face in measure.cssom.get("font_faces", []):
                for _, url in _URL_IN_SRC.findall(face.get("src", "")):
                    if url.startswith("data:"):
                        continue
                    absolute = urljoin(face.get("base") or measure.final_url, url)
                    faces[face["family"].lower()].append({"url": absolute, "page": measure.final_url})
            links.extend(measure.cssom.get("stylesheet_links", []))
        return loaded, faces, links

    def _font_source(
        self, family: str, loaded: set[str], faces: dict[str, list[dict[str, str]]], links: list[str]
    ) -> str:
        fcfg = self.cfg["fonts"]
        key = family.lower()
        if key not in loaded:
            return "system" if key in fcfg["system_families"] else "unknown"
        for face in faces.get(key, []):
            host = urlsplit(face["url"]).hostname or ""
            if host in fcfg["google_hosts"]:
                return "google_fonts"
            if host in fcfg["adobe_hosts"]:
                return "adobe_fonts"
            if _host_matches(host, urlsplit(face["page"]).hostname or ""):
                return "self_hosted"
        encoded = key.replace(" ", "+")
        for link in links:
            host = urlsplit(link).hostname or ""
            if host in fcfg["google_hosts"] and encoded in link.lower():
                return "google_fonts"
        if any((urlsplit(link).hostname or "") in fcfg["adobe_hosts"] for link in links):
            return "adobe_fonts"
        return "unknown"

    def _typography(self) -> tuple[list[dict[str, Any]], list[dict[str, str]]]:
        loaded, faces, links = self._font_index()
        tokens: list[dict[str, Any]] = []
        font_files: dict[str, dict[str, str]] = {}
        for role, selectors in self.cfg["roles"]["typography"].items():
            stacks: dict[str, float] = defaultdict(float)
            docs: dict[str, set[str]] = defaultdict(set)
            for measure in self.sample.measures:
                selector = _first_present(measure.computed_styles, selectors)
                if selector is None:
                    continue
                entry = measure.computed_styles[selector]
                stack = entry["values"].get("font-family")
                if stack:
                    stacks[stack] += entry.get("area", 0) or 1
                    docs[stack].add(measure.document_id)
            if not stacks:
                if role in ("heading", "body"):
                    self.missing.append(f"police « {role} » non mesurée")
                continue
            stack = max(stacks, key=lambda s: (stacks[s], s))
            families = _split_stack(stack)
            family = next((f for f in families if f.lower() in loaded), families[0])
            source = self._font_source(family, loaded, faces, links)
            details = self._typo_details(selectors, stack)
            face_urls = [f["url"] for f in faces.get(family.lower(), [])]
            for url in face_urls:
                font_files.setdefault(url, {"family": family, "url": url, "font_source": source})
            asset_ref = next((self.font_asset_ids[u] for u in face_urls if u in self.font_asset_ids), None)
            tokens.append(
                {
                    "role": role,
                    "font_family": family,
                    "fallbacks": [f for f in families if f != family],
                    "font_source": source,
                    "font_asset_ref": asset_ref,
                    **details,
                    "observation_type": "browser_computed",
                    "source_refs": sorted(docs[stack]),
                }
            )
        return tokens, list(font_files.values())

    def _typo_details(self, selectors: list[str], stack: str) -> dict[str, str | None]:
        """Taille, graisse, interlignage… de la mesure MOBILE la plus visible (l'app est mobile)."""
        best: tuple[int, dict[str, str]] | None = None
        fallback: tuple[int, dict[str, str]] | None = None
        for measure in self.sample.measures:
            selector = _first_present(measure.computed_styles, selectors)
            if selector is None:
                continue
            entry = measure.computed_styles[selector]
            if entry["values"].get("font-family") != stack:
                continue
            candidate = (entry.get("area", 0), entry["values"])
            if measure.viewport == "mobile" and (best is None or candidate[0] > best[0]):
                best = candidate
            if fallback is None or candidate[0] > fallback[0]:
                fallback = candidate
        values = (best or fallback or (0, {}))[1]
        return {
            "weight": values.get("font-weight") or None,
            "size": values.get("font-size") or None,
            "line_height": values.get("line-height") or None,
            "letter_spacing": values.get("letter-spacing") or None,
            "text_transform": values.get("text-transform") or None,
        }

    # rayons, ombres, espacements, breakpoints ---------------------------------------------------------

    def _simple_tokens(self, group: str, prefix: str, reader) -> list[dict[str, Any]]:
        tokens = []
        for name, selectors in self.cfg["roles"][group].items():
            counts: dict[str, float] = defaultdict(float)
            docs: dict[str, set[str]] = defaultdict(set)
            for measure in self.sample.measures:
                selector = _first_present(measure.computed_styles, selectors)
                if selector is None:
                    continue
                entry = measure.computed_styles[selector]
                value = reader(entry["values"])
                if value:
                    counts[value] += entry.get("area", 0) or 1
                    docs[value].add(measure.document_id)
            if counts:
                value = max(counts, key=lambda v: (counts[v], v))
                tokens.append(
                    {
                        "token": f"{prefix}.{name}",
                        "value": value,
                        "observation_type": "browser_computed",
                        "source_refs": sorted(docs[value]),
                    }
                )
        return tokens

    @staticmethod
    def _radius(values: dict[str, str]) -> str | None:
        value = values.get("border-radius", "")
        return value if value and value not in ("0px", "0px 0px 0px 0px") else None

    @staticmethod
    def _shadow(values: dict[str, str]) -> str | None:
        value = values.get("box-shadow", "")
        return value if value and value != "none" else None

    @staticmethod
    def _padding(values: dict[str, str]) -> str | None:
        sides = [values.get(f"padding-{s}", "") for s in ("top", "right", "bottom", "left")]
        if not all(sides) or all(s == "0px" for s in sides):
            return None
        top, right, bottom, left = sides
        if top == bottom and right == left:
            return top if top == right else f"{top} {right}"
        return " ".join(sides)

    def _breakpoints(self) -> list[dict[str, Any]]:
        counts: Counter[str] = Counter()
        docs: dict[str, set[str]] = defaultdict(set)
        unreadable = 0
        for measure in self.sample.measures:
            unreadable += measure.cssom.get("unreadable_sheets", 0)
            for query, count in measure.cssom.get("media", {}).items():
                if _WIDTH_QUERY.search(query):
                    counts[query] += count
                    docs[query].add(measure.document_id)
        top = [q for q, _ in counts.most_common(self.cfg["breakpoints"]["max_tokens"])]
        if not top:
            reason = f" ({unreadable} feuille(s) externe(s) illisible(s))" if unreadable else ""
            self.missing.append("breakpoints : aucune requête @media de largeur lue" + reason)

        def width(query: str) -> float:
            match = _WIDTH_QUERY.search(query)
            number = match.group(2) or match.group(4)
            unit = match.group(3) or match.group(5)
            return float(number) * (16 if unit in ("em", "rem") else 1)

        return [
            {
                "token": f"breakpoint.{i}",
                "value": query,
                "observation_type": "css_declared",
                "source_refs": sorted(docs[query]),
            }
            for i, query in enumerate(sorted(top, key=width), start=1)
        ]

    def build(self) -> DesignTokensResult:
        if not self.sample.measures:
            return DesignTokensResult(
                design_tokens={"colors": [], "typography": []},
                corner_style="unknown",
                missing_items=["aucune page mesurée"],
                font_files=[],
                states=[],
                unparsed_values=0,
            )
        colors = self._colors()
        typography, font_files = self._typography()
        radii = self._simple_tokens("radii", "radius", self._radius)
        button_radius = next((t["value"] for t in radii if t["token"] == "radius.button"), None)
        if button_radius is None and any(
            _first_present(m.computed_styles, self.cfg["roles"]["radii"]["button"])
            for m in self.sample.measures
        ):
            button_radius = "0px"  # boutons mesurés, sans arrondi
        tokens = {
            "colors": colors,
            "typography": typography,
            "spacing": self._simple_tokens("spacing", "spacing", self._padding),
            "radii": radii,
            "shadows": self._simple_tokens("shadows", "shadow", self._shadow),
            "breakpoints": self._breakpoints(),
        }
        return DesignTokensResult(
            design_tokens=tokens,
            corner_style=corner_style(button_radius, self.cfg["corner_style"]),
            missing_items=self.missing,
            font_files=font_files,
            states=[s | {"document_id": m.document_id} for m in self.sample.measures for s in m.states],
            unparsed_values=self.unparsed,
        )
