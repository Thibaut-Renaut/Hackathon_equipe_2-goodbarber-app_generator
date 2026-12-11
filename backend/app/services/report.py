"""Rapport de fin de run (version P04) : `run-metrics` (CostTracker) + synthèse Markdown des livrables.

Aucune URL d'aperçu (elle porte un jeton) ni aucun secret dans le rapport. P12 enrichit la synthèse.
"""

from __future__ import annotations

from typing import Any

from app.contracts.schema_registry import validate
from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode


def run_metrics(snapshot: dict[str, Any]) -> dict[str, Any]:
    metrics = {
        **snapshot,
        "pricing_ref": f"config/pricing.json@{get_settings().config['pricing']['version']}",
    }
    errors = validate("run-metrics", metrics)
    if errors:
        raise AppError(ErrorCode.schema_validation, "run-metrics invalide : " + " ; ".join(errors[:5]))
    return metrics


def _money(value: float | None) -> str:
    return "non calculé" if value is None else f"{value:.4f} $"


def markdown_report(
    *,
    intake: dict[str, Any],
    refs: dict[str, str],
    blueprint: dict[str, Any] | None,
    plan: dict[str, Any] | None,
    qa: dict[str, Any] | None,
    metrics: dict[str, Any],
    warnings: list[str],
) -> str:
    totals = metrics["totals"]
    lines = [
        f"# Rapport de run {metrics['run_id']}",
        "",
        f"- Projet : {intake['project_id']} — {intake.get('entity_name') or '(nom non fourni)'}",
        f"- Source : {', '.join(intake.get('urls') or []) or '—'}",
        f"- Durée : {totals['duration_ms'] / 1000:.1f} s (machine {totals['machine_duration_ms'] / 1000:.1f} s, "  # noqa: E501
        f"{totals.get('human_interventions', 0)} intervention(s) humaine(s))",
        f"- Appels LLM : {totals['llm_calls']} ({totals['input_tokens']} jetons en entrée, "
        f"{totals['output_tokens']} en sortie) ; coût connu : {_money(totals['cost_usd'])}",
        "",
        "## Artefacts",
        "",
    ]
    lines += [f"- `{ref}`" for _kind, ref in sorted(refs.items())]
    if blueprint:
        lines += [
            "",
            "## Application",
            "",
            f"**{blueprint['app_identity']['name']}** — {blueprint['app_identity']['short_description']}",
            "",
        ]
        for section in blueprint["sections"]:
            lines.append(
                f"- {section['title']} ({section['section_type']}) : {len(section['content_refs'])} "
                f"contenu(s){' dont générés' if section.get('contains_generated_content') else ''}"
            )
        colors = blueprint["theme"]["colors"]
        lines.append(f"- Couleur principale : {colors['primary']} ; fond : {colors['background']}")
    if plan:
        ops = plan["operations"]
        lines += [
            "",
            "## Synchronisation GoodBarber",
            "",
            f"Statut du plan : **{plan['status']}** — "
            f"{sum(o['status'] in ('verified', 'executed') for o in ops)}/{len(ops)} opération(s) vérifiée(s)",  # noqa: E501
            "",
        ]
        lines += [f"- [{o['status']}] {o['expected_effect']}" for o in ops]
        if plan["manual_checklist"]:
            lines += ["", "### À faire à la main", ""]
            lines += [f"- {t['task']} ({t['reason']})" for t in plan["manual_checklist"]]
    if qa:
        lines += [
            "",
            "## Contrôle qualité",
            "",
            f"Statut : **{qa['overall_status']}** — Application Readiness Score "
            f"**{qa['readiness_score'] if qa['readiness_score'] is not None else 'non calculé'}**/100",
            "",
            "| Axe | Score | Contrôles réussis |",
            "|---|---|---|",
        ]
        lines += [
            f"| {a['label']} | {a['score'] if a['score'] is not None else 'non calculé'} "
            f"| {a['checks_passed']}/{a['checks_run']} |"
            for a in qa.get("axis_scores", [])
        ]
        lines += ["", "Score heuristique déterministe (config/qa_rules.json), pas une précision mesurée.", ""]
        lines += [f"- [{c['status']}] {c['check_id']} : {c['message']}" for c in qa["checks"]]
        if qa["recommended_actions"]:
            lines += ["", "### Actions recommandées", ""]
            lines += [f"- {a}" for a in qa["recommended_actions"]]
    if warnings:
        lines += ["", "## Avertissements", ""]
        lines += [f"- {w}" for w in warnings[:50]]
    lines += [
        "",
        "## Limites (P04)",
        "",
        "- Découverte limitée à l'URL fournie ; 5 pages lues au plus ; 1 extrait par page.",
        "- Consolidation, complétion des lacunes et vision : passe-plat (P06–P08).",
        "- Médias référencés, non téléchargés ; droits présumés (site officiel).",
        "",
    ]
    return "\n".join(lines)
