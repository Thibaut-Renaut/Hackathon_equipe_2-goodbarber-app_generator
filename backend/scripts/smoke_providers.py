"""Test RÉEL des fournisseurs de collecte avec les clés du .env (consomme quelques crédits).

Usage (depuis backend/) :
    uv run python scripts/smoke_providers.py
    uv run python scripts/smoke_providers.py --name "Mon Hôtel" --url https://www.mon-hotel.fr \
        --location "Porticcio, Corse"

Étapes : Exa (search + pages proches), Tavily, Firecrawl search -> fusion ; Firecrawl map + scrape du site ;
open data data.corsica ; Playwright mobile + desktop (styles calculés, polices, captures).
Résultats bruts : data/smoke/<horodatage>/ (non versionné). Aucune clé n'est affichée.
Coût approximatif : 2 recherches Exa, 1 Tavily, 1 search + 1 map + 1 scrape Firecrawl.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from dataclasses import asdict, is_dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.core.logging import configure_logging  # noqa: E402
from app.core.policy import PolicyGuard  # noqa: E402
from app.providers.base import ProviderCallContext  # noqa: E402
from app.providers.browser import PlaywrightRenderer  # noqa: E402
from app.providers.exa import ExaProvider  # noqa: E402
from app.providers.firecrawl import FirecrawlProvider  # noqa: E402
from app.providers.opendata import DataFairClient  # noqa: E402
from app.providers.tavily import TavilyProvider  # noqa: E402
from app.services.search_fusion import SearchFusion  # noqa: E402

KEY_FIELDS = ["exa_api_key", "tavily_api_key", "firecrawl_api_key", "openai_api_key", "goodbarber_api_key"]


def _jsonable(obj: Any) -> Any:
    if is_dataclass(obj):
        return {k: _jsonable(v) for k, v in asdict(obj).items()}
    if isinstance(obj, dict):
        return {k: _jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_jsonable(v) for v in obj]
    return obj


class Step:
    def __init__(self, report: list[dict], name: str) -> None:
        self.report, self.name = report, name

    async def run(self, coro):
        started = time.perf_counter()
        try:
            result = await coro
            status, detail = "OK", None
        except AppError as exc:
            result, status, detail = None, f"ERREUR {exc.code.value}", exc.message
        except Exception as exc:  # erreur inattendue : on la montre sans arrêter le reste
            result, status, detail = None, f"ERREUR {type(exc).__name__}", str(exc)[:300]
        self.report.append(
            {
                "step": self.name,
                "status": status,
                "ms": int((time.perf_counter() - started) * 1000),
                "detail": detail,
            }
        )
        mark = "✔" if status == "OK" else "✘"
        print(
            f"  {mark} {self.name:<38} {status:<28} {self.report[-1]['ms']:>6} ms"
            + (f"  — {detail}" if detail else "")
        )
        return result


async def main(args: argparse.Namespace) -> int:
    configure_logging("WARNING")
    settings = get_settings()
    print("\nClés présentes dans .env (valeurs jamais affichées) :")
    for field in KEY_FIELDS:
        value = getattr(settings, field)
        print(f"  {field.upper():<22} {'oui' if value and value.get_secret_value() else 'NON'}")

    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    out = settings.data_dir / "smoke" / stamp
    out.mkdir(parents=True, exist_ok=True)
    domain = (urlsplit(args.url).hostname or "").removeprefix("www.")
    run_id = f"run_smoke{stamp}"
    discovery = ProviderCallContext(run_id, "source_discovery")
    crawl = ProviderCallContext(run_id, "crawl", registry_domains=frozenset({domain, "data.corsica"}))
    brand = ProviderCallContext(run_id, "brand_extraction", registry_domains=frozenset({domain}))
    report: list[dict] = []
    raw: dict[str, Any] = {}

    guard = PolicyGuard()
    async with httpx.AsyncClient() as client:
        exa = ExaProvider(client=client, guard=guard)
        tavily = TavilyProvider(client=client, guard=guard)
        firecrawl = FirecrawlProvider(client=client, guard=guard)
        datafair = DataFairClient(client=client, guard=guard)

        print(f"\n1. Recherche multi-fournisseurs : « {args.name} » ({args.location})")
        query = f"{args.name} {args.location}".strip()
        hits = []
        for name, coro in [
            ("Exa /search (company)", exa.search(query, max_results=8, ctx=discovery, category="company")),
            (
                "Exa pages proches (search_related)",
                exa.search_related(args.url, f"{args.name}, {args.location}", max_results=8, ctx=discovery),
            ),
            ("Tavily /search", tavily.search(f'"{args.name}" {args.location}', max_results=8, ctx=discovery)),
            ("Firecrawl /v2/search", firecrawl.search(query, max_results=8, ctx=discovery)),
        ]:
            result = await Step(report, name).run(coro)
            raw[name] = _jsonable(result)
            hits.extend(result or [])
        merged = SearchFusion().merge(hits)
        print(f"\n   {len(hits)} résultats bruts -> {len(merged)} pages uniques après fusion")
        for item in merged[:10]:
            print(f"   [{', '.join(item.providers):<26}] {item.url[:90]}")
        contribution = SearchFusion.provider_contribution(merged)
        print("   Apport par fournisseur (trouvées / trouvées par lui seul) :")
        for provider, counts in contribution.items():
            print(f"     {provider:<18} {counts['found']:>3} / {counts['unique']:>3}")
        raw["fusion"] = {"merged": _jsonable(merged), "contribution": contribution}

        print(f"\n2. Site officiel : {args.url}")
        links = await Step(report, "Firecrawl /v2/map").run(
            firecrawl.map_links(args.url, limit=50, ctx=crawl)
        )
        raw["map"] = links
        if links:
            print(f"   {len(links)} URL découvertes, ex. : " + ", ".join(link["url"] for link in links[:5]))
        page = await Step(report, "Firecrawl /v2/scrape").run(firecrawl.scrape(args.url, ctx=crawl))
        if page:
            raw["scrape"] = _jsonable(page)
            print(
                f"   titre : {page.metadata.get('title')!r} · {len(page.markdown or '')} caractères markdown"
                f" · {len(page.links)} liens · HTTP {page.status_code}"
            )

        print("\n3. Open data data.corsica")
        base = settings.config["open_data"]["portals"][0]["base_url"]
        datasets = await Step(report, "Data Fair : recherche de jeux").run(
            datafair.search_datasets(base, args.open_data_query, 5, discovery)
        )
        raw["open_data_datasets"] = datasets
        for ds in datasets or []:
            print(f"   - {ds.get('id')} : {ds.get('title')}")
        known = settings.config["open_data"]["known_datasets"][0]
        lines = await Step(report, "Data Fair : lignes jeu connu").run(
            datafair.lines(base, known["dataset_id"], q=args.open_data_query, size=3, ctx=crawl)
        )
        raw["open_data_lines"] = lines
        if lines:
            print(f"   « {known['title']} » : {lines['total']} lignes pour « {args.open_data_query} »")

    print("\n4. Charte graphique (Playwright, styles calculés)")
    async with PlaywrightRenderer(output_dir=out / "renders") as renderer:
        for viewport in ("mobile", "desktop"):
            render = await Step(report, f"Playwright {viewport}").run(
                renderer.render(args.url, ctx=brand, viewport=viewport)
            )
            if not render:
                continue
            raw[f"render_{viewport}"] = _jsonable(render) | {"html": f"<{len(render.html)} caractères>"}
            styles = render.computed_styles
            for selector, prop in [
                ("body", "background-color"),
                ("body", "color"),
                ("header", "background-color"),
                ("h1", "color"),
                ("h1 *", "color"),
                ("h1", "font-family"),
                ("button", "background-color"),
                ("a", "color"),
            ]:
                value = styles.get(selector, {}).get("values", {}).get(prop)
                if value:
                    print(f"   {viewport:<7} {selector:<7} {prop:<17} {value[:70]}")
            fonts = sorted({f["family"] for f in render.loaded_fonts})
            print(f"   {viewport:<7} polices chargées : {', '.join(fonts) or 'aucune'}")
            print(f"   {viewport:<7} captures : {', '.join(render.screenshot_paths)}")
            if render.blocked_requests:
                print(f"   {viewport:<7} requêtes bloquées (non publiques) : {len(render.blocked_requests)}")
            if render.hidden_overlays:
                print(f"   {viewport:<7} cookies masqués (sans clic) : {', '.join(render.hidden_overlays)}")

    (out / "results.json").write_text(
        json.dumps(raw, ensure_ascii=False, indent=2, default=str), encoding="utf-8"
    )
    (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    failed = [r for r in report if r["status"] != "OK"]
    print(f"\nBilan : {len(report) - len(failed)}/{len(report)} étapes OK. Résultats bruts : {out}")
    return 1 if failed else 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test réel des fournisseurs de collecte")
    parser.add_argument("--name", default="GoodBarber")
    parser.add_argument("--url", default="https://www.goodbarber.com/")
    parser.add_argument("--location", default="Ajaccio Corse")
    parser.add_argument("--open-data-query", default="hôtel Porticcio")
    sys.exit(asyncio.run(main(parser.parse_args())))
