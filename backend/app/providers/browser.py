"""Rendu navigateur (Playwright/Chromium) : captures + styles CALCULÉS + polices réellement chargées.

Matière première de la charte graphique (P07) : on mesure ce que le visiteur voit (getComputedStyle),
pas les centaines de couleurs déclarées dans le CSS brut.

Sécurité : URL vérifiée avant navigation, chaque requête de la page filtrée (hôtes non publics bloqués),
URL finale revérifiée après redirections.

Usage :
    async with PlaywrightRenderer() as renderer:
        result = await renderer.render(url, ctx=ctx, viewport="mobile")
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from playwright.async_api import Browser, Playwright, Route, async_playwright

from app.core.config import Settings, get_settings
from app.core.errors import AppError, ErrorCode
from app.core.policy import PolicyGuard
from app.core.security import UrlSafety
from app.providers.base import PageProbe, ProviderCallContext, RenderResult

TOOL = "playwright_render"

_STYLES_JS = """
([selectors, properties, maxElements]) => {
  const out = {};
  for (const selector of selectors) {
    let nodes;
    try { nodes = Array.from(document.querySelectorAll(selector)); } catch (e) { continue; }
    const entry = { count: 0, area: 0, variants: {} };
    for (const prop of properties) entry.variants[prop] = {};
    for (const el of nodes) {
      if (entry.count >= maxElements) break;
      const rect = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (rect.width < 1 || rect.height < 1 || cs.display === 'none' || cs.visibility === 'hidden'
          || parseFloat(cs.opacity) === 0) continue;
      const area = Math.round(rect.width * rect.height);
      entry.count += 1;
      entry.area += area;
      for (const prop of properties) {
        const value = cs.getPropertyValue(prop).trim();
        entry.variants[prop][value] = (entry.variants[prop][value] || 0) + area;
      }
    }
    if (entry.count > 0) out[selector] = entry;
  }
  return out;
}
"""

_FONTS_JS = """
() => Array.from(document.fonts)
  .filter(f => f.status === 'loaded')
  .map(f => ({ family: f.family.replace(/^["']|["']$/g, ''), weight: String(f.weight), style: f.style }))
"""

# Bandeaux de consentement : masqués en CSS (aucun clic, aucun consentement donné), une règle par sélecteur
# pour qu'un sélecteur non supporté n'invalide pas les autres. Retourne les sélecteurs effectivement présents.
_HIDE_CONSENT_JS = r"""
([selectors, keywordPattern, minHeight]) => {
  const hidden = [];
  const style = document.createElement('style');
  style.setAttribute('data-gb-builder', 'consent-hide');
  // 1) bandeaux connus (une règle par sélecteur : un sélecteur non supporté n'invalide pas les autres)
  for (const selector of selectors) {
    try {
      if (document.querySelector(selector)) hidden.push(selector);
      style.appendChild(document.createTextNode(`${selector} { display: none !important; }\n`));
    } catch (e) { /* sélecteur non supporté : ignoré */ }
  }
  // 2) heuristique (bandeaux maison) : élément fixe/collant, assez grand, texte « cookies / consentement »
  const keywords = new RegExp(keywordPattern, 'i');
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
    if (cs.display === 'none') continue;
    const rect = el.getBoundingClientRect();
    if (rect.height < minHeight || !keywords.test((el.innerText || '').slice(0, 2000))) continue;
    el.style.setProperty('display', 'none', 'important');
    const first = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : '';
    const cls = first ? '.' + first : '';
    hidden.push(`heuristique:${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls}`);
  }
  if (hidden.length) {
    style.appendChild(document.createTextNode('html, body { overflow: auto !important; }\n'));
  }
  document.head.appendChild(style);
  return hidden;
}
"""


def _dominant(variants: dict[str, dict[str, int]]) -> dict[str, str]:
    """Valeur dominante par propriété, pondérée par la surface visible."""
    return {prop: max(values, key=values.get) for prop, values in variants.items() if values}


class PlaywrightRenderer:
    name = "playwright"

    def __init__(
        self,
        *,
        guard: PolicyGuard | None = None,
        url_safety: UrlSafety | None = None,
        settings: Settings | None = None,
        output_dir: Path | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.cfg: dict[str, Any] = self.settings.config["providers"]["browser"]
        self.guard = guard or PolicyGuard()
        self.safety = url_safety or UrlSafety()
        self.output_dir = output_dir or self.settings.data_dir / "renders"
        self._pw: Playwright | None = None
        self._browser: Browser | None = None

    async def __aenter__(self) -> PlaywrightRenderer:
        self._pw = await async_playwright().start()
        self._browser = await getattr(self._pw, self.cfg["engine"]).launch(headless=True)
        return self

    async def __aexit__(self, *exc: object) -> None:
        if self._browser:
            await self._browser.close()
        if self._pw:
            await self._pw.stop()

    async def render(
        self,
        url: str,
        *,
        ctx: ProviderCallContext,
        viewport: str = "mobile",
        screenshot: bool = True,
        computed_styles: list[str] | None = None,
        probes: dict[str, PageProbe] | None = None,
    ) -> RenderResult:
        if self._browser is None:
            raise RuntimeError("Utiliser PlaywrightRenderer dans un « async with »")
        if viewport not in self.cfg["viewports"]:
            raise ValueError(f"Viewport inconnu : {viewport}")
        # Le fragment (#…) n'est jamais envoyé au serveur ; certains liens y portent un jeton
        # (aperçu GoodBarber #t=<jeton>) : contrôle sans fragment, navigation avec ; seul l'URL
        # normalisé est retourné.
        fragment = urlsplit(url).fragment
        url = await self.safety.acheck(url)
        self.guard.authorize(ctx, TOOL, url)
        navigate_to = f"{url}#{fragment}" if fragment else url
        ctx.cost.check_budget(ctx.run_id)

        started = time.perf_counter()
        vp = self.cfg["viewports"][viewport]
        context = await self._browser.new_context(
            viewport={"width": vp["width"], "height": vp["height"]},
            device_scale_factor=vp["device_scale_factor"],
            is_mobile=vp["is_mobile"],
            has_touch=vp["is_mobile"],
            locale="fr-FR",
        )
        blocked: list[str] = []

        async def filter_request(route: Route) -> None:
            request_url = route.request.url
            parts = urlsplit(request_url)
            allowed = parts.scheme in ("http", "https") and bool(parts.hostname)
            if allowed:
                try:
                    allowed = await asyncio.to_thread(self.safety.host_allowed, parts.hostname)
                except AppError:
                    allowed = False
            if allowed:
                await route.continue_()
            else:
                blocked.append(request_url[:200])
                await route.abort()

        try:
            await context.route("**/*", filter_request)
            page = await context.new_page()
            try:
                response = await page.goto(
                    navigate_to, wait_until="load", timeout=self.cfg["navigation_timeout_ms"]
                )
            except Exception as exc:  # timeout, DNS, TLS…
                code = ErrorCode.timeout if "Timeout" in type(exc).__name__ else ErrorCode.provider_error
                raise AppError(
                    code, f"playwright : navigation impossible ({type(exc).__name__})", True, "playwright"
                ) from exc
            final_url = await self.safety.acheck(page.url)
            if response is not None and response.status >= 400:
                code = ErrorCode.not_found if response.status == 404 else ErrorCode.blocked_by_site
                raise AppError(
                    code, f"playwright : HTTP {response.status} sur {final_url}", False, "playwright"
                )
            # sites avec requêtes permanentes (analytics, chat) : on continue sans networkidle
            with contextlib.suppress(Exception):
                await page.wait_for_load_state("networkidle", timeout=5000)
            await page.wait_for_timeout(self.cfg["settle_ms"])
            hidden_overlays = await page.evaluate(
                _HIDE_CONSENT_JS,
                [self.cfg["consent_banner_selectors"], self.cfg["consent_keywords_pattern"], 80],
            )
            if hidden_overlays:
                await page.wait_for_timeout(150)  # laisser le navigateur recalculer la mise en page

            selectors = computed_styles if computed_styles is not None else self.cfg["style_selectors"]
            raw_styles = await page.evaluate(
                _STYLES_JS, [selectors, self.cfg["style_properties"], self.cfg["max_elements_per_selector"]]
            )
            styles = {
                sel: {
                    "count": e["count"],
                    "area": e["area"],
                    "values": _dominant(e["variants"]),
                    "variants": e["variants"],
                }
                for sel, e in raw_styles.items()
            }
            fonts = await page.evaluate(_FONTS_JS)
            html = await page.content()

            paths: list[str] = []
            if screenshot:
                self.output_dir.mkdir(parents=True, exist_ok=True)
                stem = hashlib.sha1(final_url.encode()).hexdigest()[:12] + f"_{viewport}"
                fold, full = self.output_dir / f"{stem}_fold.png", self.output_dir / f"{stem}_full.png"
                await page.screenshot(path=str(fold))
                await page.screenshot(path=str(full), full_page=True)
                paths = [str(fold), str(full)]
            # sondes après mesure et captures : un survol forcé ne doit fausser ni l'un ni l'autre
            probe_results: dict[str, Any] = {}
            for probe_name, probe in (probes or {}).items():
                try:
                    probe_results[probe_name] = await probe(page)
                except Exception as exc:  # une sonde en échec n'invalide pas le rendu
                    probe_results[probe_name] = {"error": type(exc).__name__}
        finally:
            await context.close()

        ctx.cost.record_provider(ctx.run_id, ctx.node_id, TOOL)
        return RenderResult(
            url=url,
            final_url=final_url,
            viewport=viewport,
            html=html,
            screenshot_paths=paths,
            computed_styles=styles,
            loaded_fonts=[dict(t) for t in {tuple(sorted(f.items())) for f in fonts}],
            blocked_requests=blocked,
            hidden_overlays=hidden_overlays,
            probes=probe_results,
            duration_ms=int((time.perf_counter() - started) * 1000),
        )
