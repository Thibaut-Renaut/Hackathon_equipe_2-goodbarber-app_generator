"""QaRules — version P04 : 3 règles déterministes + capture de l'aperçu (P12 complète).

1. refs_resolved      : toute référence du blueprint (faits, contenus, médias) existe ;
2. navigation_valid   : navigation non vide, ordre 1..n, chaque entrée pointe vers une rubrique du blueprint ;
3. sync_verified      : toutes les opérations du plan sont vérifiées (ou plan non exécuté ⇒ not_run).
Identifiants, catégories, sévérités et poids : config/qa_rules.json (readiness_score = poids des checks passés
/ poids des checks exécutés × 100).
"""

from __future__ import annotations

from typing import Any

from app.contracts.schema_registry import schema_version, validate
from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.services.intake import now_iso

REFS, NAV, SYNC, PREVIEW = (
    "prov.refs_resolve",
    "nav.items_point_to_existing_sections",
    "sync.remote_state_matches_plan",
    "preview.captured",
)


def _rules() -> tuple[dict[str, dict[str, Any]], dict[str, int]]:
    cfg = get_settings().config["qa_rules"]
    return {r["check_id"]: r for r in cfg["rules"]}, cfg["severity_weights"]


def _check(
    check_id: str, method: str, ok: bool | None, message: str, refs: list[str] | None = None
) -> dict[str, Any]:
    rule = _rules()[0][check_id]
    status = "not_run" if ok is None else ("passed" if ok else "failed")
    return {
        "check_id": check_id,
        "category": rule["category"],
        "method": method,
        "status": status,
        "severity": rule["severity"],
        "message": message,
        "related_refs": refs or [],
    }


def run_qa(
    *,
    project_id: str,
    run_id: str,
    blueprint: dict[str, Any] | None,
    blueprint_ref: str | None,
    plan: dict[str, Any] | None,
    plan_ref: str | None,
    known_facts: set[str],
    known_contents: set[str],
    known_assets: set[str],
    coverage: dict[str, int],
    preview: dict[str, Any] | None,
) -> dict[str, Any]:
    checks: list[dict[str, Any]] = []
    if blueprint is None:
        checks.append(_check(REFS, "rule", None, "Pas de blueprint"))
        checks.append(_check(NAV, "rule", None, "Pas de blueprint"))
    else:
        missing: list[str] = []
        refs = list(blueprint["app_identity"].get("fact_refs", []))
        for section in blueprint["sections"]:
            missing += [c for c in section["content_refs"] if c not in known_contents]
            missing += [f for f in section.get("fact_refs", []) if f not in known_facts]
            missing += [a for a in section.get("asset_refs", []) if a not in known_assets]
        missing += [f for f in refs if f not in known_facts]
        checks.append(
            _check(
                REFS,
                "rule",
                not missing,
                "Toutes les références du blueprint existent"
                if not missing
                else f"{len(missing)} référence(s) introuvable(s)",
                missing[:20],
            )
        )
        section_ids = {s["section_id"] for s in blueprint["sections"]}
        items = blueprint["navigation"]["items"]
        bad = [i["section_ref"] for i in items if i["section_ref"] not in section_ids]
        orders_ok = sorted(i["order"] for i in items) == list(range(1, len(items) + 1))
        nav_ok = bool(items) and not bad and orders_ok
        checks.append(
            _check(
                NAV,
                "rule",
                nav_ok,
                "Navigation cohérente" if nav_ok else "Navigation incohérente (cible ou ordre)",
                bad,
            )
        )
    if plan is None or plan["status"] in ("draft", "dry_run_ok", "dry_run_failed", "awaiting_approval"):
        checks.append(_check(SYNC, "remote_read", None, "Synchronisation non exécutée (plan non approuvé)"))
    else:
        unverified = [o["op_id"] for o in plan["operations"] if o["status"] not in ("verified", "executed")]
        checks.append(
            _check(
                SYNC,
                "remote_read",
                not unverified,
                "Toutes les opérations sont vérifiées par relecture"
                if not unverified
                else f"{len(unverified)} opération(s) non vérifiée(s)",
                unverified,
            )
        )
    if preview and preview.get("screenshot_paths"):
        checks.append(
            _check(
                PREVIEW,
                "remote_read",
                True,
                "Capture de l'aperçu GoodBarber enregistrée",
                preview["screenshot_paths"],
            )
        )
    else:
        checks.append(
            _check(PREVIEW, "remote_read", None, (preview or {}).get("note") or "Aperçu non capturé")
        )
    failed = [c for c in checks if c["status"] == "failed"]
    ran = [c for c in checks if c["status"] != "not_run"]
    weights = _rules()[1]
    score = None
    if ran:
        total = sum(weights[c["severity"]] for c in ran)
        score = round(100 * sum(weights[c["severity"]] for c in ran if c["status"] == "passed") / total, 1)
    blocking = [c["message"] for c in failed if c["severity"] in ("critical", "high")]
    overall = (
        "failed" if blocking else ("passed_with_warnings" if failed or len(ran) < len(checks) else "passed")
    )
    report = {
        "schema_version": schema_version("qa-report"),
        "project_id": project_id,
        "run_id": run_id,
        "created_at": now_iso(),
        "blueprint_ref": blueprint_ref,
        "sync_plan_ref": plan_ref,
        "overall_status": overall,
        "readiness_score": score,
        "checks": checks,
        "coverage_summary": coverage,
        "blocking_issues": blocking,
        "recommended_actions": [t["task"] for t in (plan or {}).get("manual_checklist", [])],
    }
    errors = validate("qa-report", report)
    if errors:
        raise AppError(ErrorCode.schema_validation, "qa-report invalide : " + " ; ".join(errors[:5]))
    return report
