"""Test réel du client LLM : agent source_qualifier sur les résultats du dernier smoke_providers.

    uv run python scripts/smoke_llm.py                 # utilise data/smoke/<dernier>/results.json
    uv run python scripts/smoke_llm.py --max 15

Affiche les décisions, les tokens, le coût (config/pricing.json) et l'état des traces LangSmith.
Consomme quelques centimes d'OpenAI. Aucune clé n'est affichée.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.agents.base import run_agent, untrusted  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.costs import CostTracker  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.core.ids import new_id  # noqa: E402
from app.core.tracing import configure_tracing  # noqa: E402
from app.providers.base import ProviderCallContext  # noqa: E402
from app.providers.llm import OpenAIClient  # noqa: E402


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--max", type=int, default=12)
    parser.add_argument("--name", default="GoodBarber")
    parser.add_argument("--location", default="Ajaccio, Corse")
    args = parser.parse_args()

    settings = get_settings()
    runs = sorted((settings.data_dir / "smoke").glob("*/results.json"))
    if not runs:
        raise SystemExit("Lancer d'abord scripts/smoke_providers.py (aucun résultat de recherche).")
    merged = json.loads(runs[-1].read_text(encoding="utf-8"))["fusion"]["merged"][: args.max]
    candidates = [
        {
            "candidate_id": f"c{i + 1}",
            "providers": m["providers"],
            "queries": m["queries"],
            "url": m["url"],
            "title": m.get("best_title"),
            "snippet": (m.get("best_snippet") or "")[:400],
        }
        for i, m in enumerate(merged)
    ]
    tracing = configure_tracing(settings)
    print(f"LangSmith : {'actif' if tracing else 'inactif'} (projet {settings.langsmith_project})")
    print(f"{len(candidates)} candidats tirés de {runs[-1].parent.name}")

    run_id, project_id = new_id("run"), new_id("prj")
    tracker = CostTracker(settings)
    tracker.start_run(run_id, project_id)
    ctx = ProviderCallContext(run_id=run_id, node_id="source_discovery", cost=tracker)
    llm = OpenAIClient(settings=settings)
    try:
        result = await run_agent(
            "source_qualifier",
            {
                "entity_name": args.name,
                "description": None,
                "location_hint": args.location,
                "user_urls": ["https://www.goodbarber.com/"],
                "official_outbound_links": [],
                "candidates": untrusted("search_results", candidates),
            },
            llm=llm,
            ctx=ctx,
        )
    except AppError as exc:
        raise SystemExit(f"✘ {exc.code.value} : {exc.message}") from exc
    finally:
        await llm.client.aclose()

    data = result.data
    print(
        f"✔ {result.role} v{result.prompt_version} · {result.model} · {result.attempts} essai(s) · "
        f"{result.input_tokens} + {result.output_tokens} tokens · {result.duration_ms} ms"
    )
    entity = data["entity"]
    print(f"Entité : {entity['primary_name']} ({entity['status']}, {entity['organization_type']})")
    by_id = {c["candidate_id"]: c["url"] for c in candidates}
    for c in data["candidates"]:
        known = "" if c["candidate_id"] in by_id else "  ⚠ id inconnu"
        print(
            f"  {c['decision']:6} {c['officiality']:18} rel={c['relevance']:.2f} "
            f"{by_id.get(c['candidate_id'], c['candidate_id'])[:70]}{known}"
        )
    print("Requêtes suggérées :", data["next_suggested_queries"])
    snap = tracker.snapshot(run_id)
    print(f"Coût : {snap['totals']['cost_usd']} $ (grille {snap['pricing_ref']})")
    out = settings.data_dir / "smoke" / "llm_source_qualifier.json"
    out.write_text(
        json.dumps({"result": data, "metrics": snap}, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Sortie complète : {out}")


if __name__ == "__main__":
    asyncio.run(main())
