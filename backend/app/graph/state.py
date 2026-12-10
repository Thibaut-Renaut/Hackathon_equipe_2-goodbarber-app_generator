"""PipelineState — forme DÉFINITIVE de l'état du graphe (P05–P12 ne changent que l'intérieur des nœuds).

L'état ne transporte que des références : les données vivent dans l'ArtifactStore (artefacts versionnés) et
les dépôts SQLite (sources, documents, faits, médias). Les listes et dictionnaires partagés par la branche
parallèle (charte ∥ extraction) ont un réducteur, pour que deux nœuds simultanés ne s'écrasent pas.
"""

from __future__ import annotations

import operator
from typing import Annotated, Any, TypedDict


def merge_refs(left: dict[str, str] | None, right: dict[str, str] | None) -> dict[str, str]:
    """Dernière version de chaque type d'artefact (`type` → `type:vN`)."""
    return {**(left or {}), **(right or {})}


class RunOptions(TypedDict, total=False):
    gap_filler: bool  # nœud optionnel (désactivable)
    review_dna: bool  # pause après le Business DNA (autonomy = review_each_stage)
    review_blueprint: bool  # pause sur le blueprint avant le sync plan
    until: str | None  # arrêt après ce nœud (CLI --until)
    capture_preview: bool  # capture de l'aperçu GoodBarber en QA
    excluded_platforms: list[str]  # domaines exclus de la découverte (ex. youtube.com, x.com)


class PipelineState(TypedDict, total=False):
    project_id: str
    run_id: str
    options: RunOptions
    refs: Annotated[dict[str, str], merge_refs]  # artefacts produits (dernière version par type)
    warnings: Annotated[list[str], operator.add]
    errors: Annotated[list[dict[str, Any]], operator.add]  # AppError.to_dict() (codes de agent-result)
    approval: dict[str, Any] | None  # dernière décision humaine sur le sync plan (validation-decision)
    stopped_at: str | None  # nœud après lequel le run s'est arrêté (--until)
    status: str  # running | awaiting_approval | completed | failed | rejected
