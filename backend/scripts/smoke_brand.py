"""Test réel de la charte P07 : mesure Playwright + inventaire médias + agent brand (OpenAI, vision).

    uv run python scripts/smoke_brand.py     # page fixture locale (tests/brand/fixtures/hotel.html)
    uv run python scripts/smoke_brand.py --url https://www.exemple.fr --name "Mon Hôtel" --type hôtel
    uv run python scripts/smoke_brand.py --sans-ia   # mesures + inventaire seulement, sans OpenAI

Affiche le logo retenu, le thème mobile (avec l'origine de chaque valeur), les contrastes, les corrections
faites par le service, les manques, les tokens et le coût (config/pricing.json). Résultat complet dans
data/smoke/brand_<hôte>.json, mesures brutes et captures dans data/projects/<id>/.
Consomme quelques centimes d'OpenAI (rien avec --sans-ia). Aucune clé n'est affichée.
"""

from __future__ import annotations

import argparse
import asyncio
import functools
import http.server
import json
import sys
import tempfile
import threading
from pathlib import Path
from urllib.parse import urlsplit

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests" / "brand"))

from app.agents.brand import BrandAgent, BrandInputs  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.costs import CostTracker  # noqa: E402
from app.core.ids import new_id  # noqa: E402
from app.core.security import UrlSafety  # noqa: E402
from app.core.tracing import configure_tracing  # noqa: E402
from app.providers.base import ProviderCallContext  # noqa: E402
from app.providers.browser import PlaywrightRenderer  # noqa: E402
from app.providers.llm import OpenAIClient  # noqa: E402
from app.services.assets import AssetInventoryService, AssetPage  # noqa: E402
from app.services.style_sampler import ComputedStyleSampler, SamplePage  # noqa: E402
from app.storage.files import ProjectPaths  # noqa: E402


class _LocalFixtureSafety(UrlSafety):
    """Mode fixture uniquement : autorise le serveur local de test, garde le blocage du reste du privé."""

    def host_allowed(self, host: str) -> bool:
        return host == "127.0.0.1" or super().host_allowed(host)


def _serve_fixture() -> tuple[str, http.server.ThreadingHTTPServer]:
    from brand_helpers import build_site

    root = build_site(Path(tempfile.mkdtemp(prefix="brand_site_")))

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args, **kwargs):
            return None

    handler = functools.partial(Quiet, directory=str(root))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/hotel.html", server


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", help="page d'accueil du site (sinon : fixture locale)")
    parser.add_argument("--name", default="Les Jardins du Golfe")
    parser.add_argument("--type", default="hôtel")
    parser.add_argument(
        "--sans-ia", action="store_true", help="ne pas appeler l'agent : charte tirée des seules mesures"
    )
    args = parser.parse_args()

    settings = get_settings()
    server = None
    if args.url:
        url, safety = args.url, UrlSafety()
    else:
        (url, server), safety = _serve_fixture(), _LocalFixtureSafety()
    host = urlsplit(url).hostname or ""
    tracing = configure_tracing(settings)
    print(f"LangSmith : {'actif' if tracing else 'inactif'} · page : {url}")

    run_id, project_id = new_id("run"), new_id("prj")
    paths = ProjectPaths(project_id).ensure()
    tracker = CostTracker(settings)
    tracker.start_run(run_id, project_id)
    registry = frozenset({host})
    brand_ctx = ProviderCallContext(run_id, "brand_extraction", registry, tracker)
    # téléchargement des médias : nœud « crawl » en attendant la décision ADR-060
    assets_ctx = ProviderCallContext(run_id, "crawl", registry, tracker)
    document_id = new_id("doc")

    async with PlaywrightRenderer(url_safety=safety, output_dir=paths.shots, settings=settings) as renderer:
        sampler = ComputedStyleSampler(renderer, paths=paths, settings=settings)
        sample = await sampler.sample([SamplePage(url, document_id)], brand_ctx)
    if not sample.measures:
        raise SystemExit(f"✘ aucune mesure : {sample.errors}")
    tokens = sampler.derive_design_tokens(sample)

    async with httpx.AsyncClient() as client:
        html = (await client.get(safety.check(url), timeout=30, follow_redirects=False)).text
        font_urls = [f["url"] for f in tokens.font_files]
        page = AssetPage(sample.measures[0].final_url, document_id, html, font_urls)
        assets = await AssetInventoryService(
            paths=paths, official_domains={host}, client=client, settings=settings, url_safety=safety
        ).build([page], assets_ctx, entity_name=args.name)
    font_ids = {
        a["source_url"]: a["asset_id"] for a in assets.inventory["assets"] if a["asset_type"] == "font"
    }
    tokens = sampler.derive_design_tokens(sample, font_asset_ids=font_ids)
    if server:
        server.shutdown()

    inputs = BrandInputs(project_id, args.name, args.type, sample, tokens, assets)
    if args.sans_ia:
        result = await BrandAgent(None, settings=settings).run(inputs, brand_ctx)
    else:
        llm = OpenAIClient(settings=settings)
        try:
            result = await BrandAgent(llm, settings=settings).run(inputs, brand_ctx)
        finally:
            await llm.client.aclose()

    design = result.brand_design
    if result.run:
        run = result.run
        print(
            f"✔ brand v{run.prompt_version} · {run.model} · {run.attempts} appel(s) · "
            f"{run.input_tokens} + {run.output_tokens} tokens · {run.duration_ms} ms"
        )
    elif args.sans_ia:
        print("ℹ charte sans IA (--sans-ia) : aucun appel OpenAI, valeurs tirées des seules mesures")
    else:
        print(f"⚠ charte sans IA (repli après échec de l'agent) : {result.errors}")
    logos = design["logos"]
    by_id = {a["asset_id"]: a for a in assets.inventory["assets"]}
    logo_url = by_id[logos["primary_logo_ref"]]["source_url"] if logos["primary_logo_ref"] else None
    print(f"Logo : {logos['status']} · {logo_url} · {logos['selection_reason']}")
    print("Thème mobile :")
    for name, color in design["mobile_theme"]["colors"].items():
        print(f"  {name:16} {color['value']}  {color['origin']:18} {color.get('based_on_token') or ''}")
    for name, font in design["mobile_theme"]["fonts"].items():
        print(f"  police {name:9} {font['family']}  ({font['origin']})")
    theme = design["mobile_theme"]
    print(f"  angles : {theme['corner_style']} · mots-clés : {theme['style_keywords']}")
    for check in design["mobile_theme"]["contrast_checks"]:
        mark = "✔" if check["passes_aa"] else "✘"
        print(f"  contraste {mark} {check['foreground']} sur {check['background']} : {check['ratio']}:1")
    print("Corrections du service :", result.corrections or "aucune")
    print("Manques :", design["coverage"]["missing_items"] or "aucun")
    snap = tracker.snapshot(run_id)
    print(f"Coût : {snap['totals']['cost_usd']} $ (grille {snap['pricing_ref']})")
    out = settings.data_dir / "smoke" / f"brand_{host.replace(':', '_')}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        json.dumps(
            {"brand_design": design, "corrections": result.corrections, "metrics": snap},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Résultat : {out}")


if __name__ == "__main__":
    asyncio.run(main())
