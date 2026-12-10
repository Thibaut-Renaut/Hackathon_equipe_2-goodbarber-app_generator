"""Lance le pipeline de bout en bout et affiche les événements en direct.

    uv run python scripts/run_pipeline.py --url https://exemple.fr --name "Mon organisation" --profile demo
    uv run python scripts/run_pipeline.py --url https://exemple.fr --approve          # approuve le sync plan
    uv run python scripts/run_pipeline.py --resume run_01… --approve                  # reprise après
    interruption
    # s'arrête après un nœud
    uv run python scripts/run_pipeline.py --url https://exemple.fr --until crawl

Sans --approve, le run s'arrête AVANT toute écriture GoodBarber (statut awaiting_approval) : relire le plan
(data/projects/<projet>/artifacts/goodbarber_sync_plan/), puis reprendre avec --resume <run_id> --approve.
--reject refuse le plan (aucune écriture ; QA et rapport sont quand même produits).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError, ErrorCode  # noqa: E402
from app.core.tracing import configure_tracing  # noqa: E402
from app.graph.build import NODE_ORDER  # noqa: E402
from app.graph.runner import PipelineRunner, RunStatus  # noqa: E402
from app.graph.runtime import live_runner  # noqa: E402


async def _print_events(runner: PipelineRunner, run_id: str, stop: asyncio.Event, start_seq: int = 0) -> int:
    seen = start_seq
    while True:
        for event in runner.deps.events.history(run_id, seen):
            seen = event["seq"]
            data = event.get("data") or {}
            extra = " ".join(
                f"{k}={v}" for k, v in data.items() if k in ("code", "status", "facts", "duration_ms")
            )
            print(
                f"[{event['seq']:>3}] {event['ts'][11:19]} {event['node']:<24} {event['type']:<16} "
                f"{event['message'][:110]} {extra}".rstrip(),
                flush=True,
            )
        if stop.is_set():
            return seen
        await asyncio.sleep(0.3)


async def _with_printer(runner: PipelineRunner, run_id: str, coro, start_seq: int = 0) -> RunStatus:  # noqa: ANN001
    stop = asyncio.Event()
    printer = asyncio.create_task(_print_events(runner, run_id, stop, start_seq))
    try:
        return await coro
    finally:
        stop.set()
        await printer


def _summary(status: RunStatus, runner: PipelineRunner) -> None:
    print("\n=== Run", status.run_id, "—", status.status, "===")
    if status.error:
        print("Erreur :", json.dumps(status.error, ensure_ascii=False))
    for kind, ref in sorted(status.refs.items()):
        print(f"  {kind:<26} {ref}")
    if status.status == "awaiting_approval":
        kind = (status.interrupt or {}).get("kind")
        print(f"\nEn attente d'une décision humaine ({kind}). Pour approuver :")
        print(f"  uv run python scripts/run_pipeline.py --resume {status.run_id} --approve")
    report = get_settings().data_dir / "runs" / status.run_id / "report.md"
    if report.exists():
        print(f"\nRapport : {report}")


async def _resync(runner: PipelineRunner, run_id: str) -> RunStatus:
    """Le plan déjà approuvé est réexécuté (opérations vérifiées non rejouées), puis QA et rapport.
    Aucune nouvelle approbation n'est créée : le plan doit porter celle d'origine."""
    status = await runner.status(run_id)
    plan = runner.deps.store.load(status.refs["goodbarber_sync_plan"], status.project_id)
    if not plan.get("approval"):
        raise AppError(ErrorCode.policy_denied, "Plan non approuvé : --resync refusé", False)
    state = {"project_id": status.project_id, "run_id": run_id, "options": {}, "refs": dict(status.refs)}
    for node in ("goodbarber_sync", "qa", "report"):
        update = await getattr(runner.nodes, node)(state)
        state["refs"].update(update.get("refs") or {})
    status.refs = state["refs"]
    return status


async def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--url", help="site officiel de l'organisation")
    parser.add_argument("--name", help="nom de l'organisation (sinon : domaine)")
    parser.add_argument("--location", help="indice de localisation (ville, région)")
    parser.add_argument("--profile", choices=["demo", "full"], default="demo")
    parser.add_argument("--until", choices=NODE_ORDER, help="s'arrêter après ce nœud")
    parser.add_argument("--resume", metavar="RUN_ID", help="reprendre un run interrompu")
    decision = parser.add_mutually_exclusive_group()
    decision.add_argument("--approve", action="store_true", help="approuver le plan de synchronisation")
    decision.add_argument("--reject", action="store_true", help="refuser le plan de synchronisation")
    parser.add_argument(
        "--resync",
        metavar="RUN_ID",
        help="rejouer la synchro d'un run approuvé (opérations non vérifiées seulement), puis QA",
    )
    parser.add_argument("--no-preview", action="store_true", help="ne pas capturer l'aperçu GoodBarber")
    parser.add_argument(
        "--exclude",
        default="",
        help="domaines exclus de la recherche, séparés par des virgules (youtube.com,x.com)",
    )
    args = parser.parse_args()
    if not (args.url or args.name) and not args.resume and not args.resync:
        parser.error("--url ou --name (recherche par nom), --resume ou --resync est obligatoire")
    configure_tracing()
    verdict = (
        {"decision": "approved", "reviewer": "cli"}
        if args.approve
        else ({"decision": "rejected", "reviewer": "cli"} if args.reject else None)
    )
    async with live_runner() as runner:
        try:
            if args.resync:
                status = await _with_printer(
                    runner,
                    args.resync,
                    _resync(runner, args.resync),
                    (runner.deps.events.history(args.resync) or [{"seq": 0}])[-1]["seq"],
                )
            elif args.resume:
                last = (runner.deps.events.history(args.resume) or [{"seq": 0}])[-1]["seq"]
                status = await _with_printer(runner, args.resume, runner.resume(args.resume, verdict), last)
            else:
                project_id, intake_ref = runner.create_project(
                    url=args.url, name=args.name, profile=args.profile, location_hint=args.location
                )
                print(f"Projet {project_id} ({intake_ref})")
                run_id, state, until = await runner.prepare(
                    project_id,
                    options={
                        "until": args.until,
                        "capture_preview": not args.no_preview,
                        "excluded_platforms": [
                            d.strip().lower() for d in args.exclude.split(",") if d.strip()
                        ],
                    },
                )
                status = await _with_printer(runner, run_id, runner.drive(run_id, state, until))
            while (
                status.status == "awaiting_approval"
                and verdict is not None
                and (status.interrupt or {}).get("kind")
                in ("sync_approval", "review_dna", "review_blueprint")
            ):
                last = (runner.deps.events.history(status.run_id) or [{"seq": 0}])[-1]["seq"]
                status = await _with_printer(
                    runner, status.run_id, runner.resume(status.run_id, verdict), last
                )
        except AppError as exc:
            print("Erreur :", json.dumps(exc.to_dict(), ensure_ascii=False))
            raise SystemExit(1) from exc
        _summary(status, runner)


if __name__ == "__main__":
    asyncio.run(main())
