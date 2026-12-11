"""Synchronisation GoodBarber hors pipeline, pour un projet déjà analysé (ex. après correction du planner).

Usage :
  uv run python scripts/gb_resync.py resume <project_id>
      relance le DERNIER plan déjà approuvé (ex. arrêté par max_calls) ;
  uv run python scripts/gb_resync.py plan <project_id>
      dry-run : recalcule le plan depuis le blueprint et les contenus enregistrés, l'état GoodBarber relu ;
      enregistre le plan (brouillon) et affiche ce qu'il créerait ou changerait. Aucune écriture ;
  uv run python scripts/gb_resync.py apply <project_id> --approved-by <nom>
      approbation humaine explicite du dernier plan brouillon (enregistrée comme validation-decision),
      puis exécution.

Garanties (celles du SyncExecutor) : plan approuvé obligatoire, idempotence (journal local + relecture avant
écriture : rien n'est dupliqué), vérification après écriture, aucune suppression ni publication.
"""

from __future__ import annotations

import argparse
import asyncio
import collections
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.contracts.schema_registry import schema_version, validate  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.costs import CostTracker  # noqa: E402
from app.core.ids import new_id  # noqa: E402
from app.core.policy import PolicyGuard  # noqa: E402
from app.graph.policies import call_context  # noqa: E402
from app.providers.goodbarber.gateway import LiveGoodBarberGateway  # noqa: E402
from app.services.capability_registry import CapabilityRegistry  # noqa: E402
from app.services.sync_executor import SyncExecutor  # noqa: E402
from app.services.sync_planner import VALUES_FUNCTION, SyncPlanner, flatten_values  # noqa: E402
from app.storage.artifacts import ArtifactStore  # noqa: E402
from app.storage.db import make_engine, make_session_factory  # noqa: E402
from app.storage.files import ProjectPaths  # noqa: E402
from app.storage.models import ValidationDecisionRow  # noqa: E402


def _context(project_id: str, store: ArtifactStore, node: str) -> tuple[Any, CostTracker]:
    registry_ref = store.latest(project_id, "source_registry")
    domains: frozenset[str] = frozenset()
    if registry_ref:
        sources = store.load(registry_ref, project_id)["sources"]
        domains = frozenset(s["domain"] for s in sources if s["status"] != "rejected")
    run_id = "resync_" + datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
    cost = CostTracker()
    cost.start_run(run_id, project_id)
    return call_context(node, run_id, cost, domains), cost


def _latest(store: ArtifactStore, project_id: str, kind: str) -> dict[str, Any]:
    ref = store.latest(project_id, kind)
    if not ref:
        raise SystemExit(f"Artefact {kind} absent du projet {project_id}")
    return store.load(ref, project_id)


async def plan(project_id: str, store: ArtifactStore) -> int:
    blueprint = _latest(store, project_id, "app_blueprint")
    package = _latest(store, project_id, "content_package")
    inventory = _latest(store, project_id, "asset_inventory")
    registry = CapabilityRegistry(_latest(store, project_id, "goodbarber_capabilities"))
    ctx, _ = _context(project_id, store, "sync_planner")
    gateway = LiveGoodBarberGateway(guard=PolicyGuard())
    try:
        remote = await gateway.list_sections(ctx)
        values = {f: flatten_values(await gateway.get_values(f, ctx)) for f in VALUES_FUNCTION.values()}
    finally:
        await gateway.aclose()
    planner = SyncPlanner(registry)
    draft = planner.build(
        project_id=project_id,
        version=len(store.list_versions(project_id, "goodbarber_sync_plan")) + 1,
        blueprint=blueprint,
        blueprint_ref=store.latest(project_id, "app_blueprint"),
        registry_ref=store.latest(project_id, "goodbarber_capabilities"),
        contents={c["content_id"]: c for c in package["items"]},
        remote_sections=remote,
        snapshot_path=None,
        remote_values=values,
        assets={a["asset_id"]: a for a in inventory["assets"]},
    )
    result = planner.finalize(draft)  # sans sync_mapper : ce qu'aucune règle ne couvre reste manuel
    ref = store.save(project_id, "goodbarber_sync_plan", result)
    s = result["diff"]["summary"]
    counts = f"{s['create']} création(s), {s['update']} mise(s) à jour, {s['unchanged']} inchangé(s)"
    print(f"Dry-run {ref} : {counts}")
    print("Aucune écriture. Opérations du plan :")
    for op in result["operations"]:
        print(f"  - {op['expected_effect'][:140]}")
    print(f"\nPour écrire après relecture : gb_resync.py apply {project_id} --approved-by <nom>")
    return 0


def approve(project_id: str, store: ArtifactStore, sessions: Any, reviewer: str) -> dict[str, Any]:
    ref = store.latest(project_id, "goodbarber_sync_plan")
    current = store.load(ref, project_id) if ref else None
    if not current or current["status"] != "awaiting_approval":
        raise SystemExit("Aucun plan brouillon à approuver : lancer d'abord `plan`.")
    record = {
        "schema_version": schema_version("validation-decision"),
        "decision_id": new_id("val"),
        "project_id": project_id,
        "target_type": "goodbarber_sync_plan",
        "target_ref": ref,
        "decision": "approved",
        "decided_by": {"kind": "human", "reviewer": reviewer[:100], "policy_rule": None},
        "created_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "comments": ["approbation par gb_resync.py apply"],
        "patches": [],
        "resulting_version": None,
        "resume_node": "goodbarber_sync",
    }
    errors = validate("validation-decision", record)
    if errors:
        raise SystemExit("validation-decision invalide : " + " ; ".join(errors[:3]))
    with sessions.begin() as session:
        session.add(
            ValidationDecisionRow(decision_id=record["decision_id"], project_id=project_id, data=record)
        )
    approved = {
        **current,
        "version": len(store.list_versions(project_id, "goodbarber_sync_plan")) + 1,
        "status": "approved",
        "approval": {"validation_decision_ref": record["decision_id"]},
        "operations": [{**o, "status": "approved"} for o in current["operations"]],
    }
    store.save(project_id, "goodbarber_sync_plan", approved, status="approved")
    return approved


async def execute(project_id: str, store: ArtifactStore, sessions: Any, plan_data: dict[str, Any]) -> int:
    print(f"Exécution : statut {plan_data['status']}, {len(plan_data['operations'])} opération(s)")
    ctx, _ = _context(project_id, store, "goodbarber_sync")
    gateway = LiveGoodBarberGateway(guard=PolicyGuard())
    paths = ProjectPaths(project_id, get_settings().data_dir).ensure()

    async def on_event(op: dict[str, Any]) -> None:
        if op["status"] not in ("verified", "skipped_existing"):
            print(f"  {op['tool']} → {op['status']}")

    try:
        executor = SyncExecutor(gateway=gateway, sessions=sessions, paths=paths, project_id=project_id)
        done = await executor.execute(plan_data, ctx, on_event)
    finally:
        await gateway.aclose()
    done["version"] = len(store.list_versions(project_id, "goodbarber_sync_plan")) + 1
    new_ref = store.save(project_id, "goodbarber_sync_plan", done, status="approved")
    counts = collections.Counter(o["status"] for o in done["operations"])
    print(f"Résultat {new_ref} : {done['status']} — {dict(counts)} ; écritures envoyées : {executor.writes}")
    for op in done["operations"]:
        if op["status"] in ("failed", "skipped"):
            print(f"  ! {op['tool_name']} ({op['target_element']}) : {op['result'].get('error_message')}")
    return 0


async def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("action", choices=("resume", "plan", "apply"))
    parser.add_argument("project_id")
    parser.add_argument("--approved-by", default=None)
    args = parser.parse_args()
    sessions = make_session_factory(make_engine())
    store = ArtifactStore(sessions)
    if args.action == "plan":
        return await plan(args.project_id, store)
    if args.action == "apply":
        if not args.approved_by:
            raise SystemExit("apply exige --approved-by <nom> (approbation humaine)")
        return await execute(
            args.project_id, store, sessions, approve(args.project_id, store, sessions, args.approved_by)
        )
    current = _latest(store, args.project_id, "goodbarber_sync_plan")
    if not current.get("approval"):
        raise SystemExit("Le dernier plan n'est pas approuvé : utiliser plan puis apply.")
    return await execute(args.project_id, store, sessions, current)


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
