"""Intake : construit et valide le `project-intake` d'un projet (nœud intake de P04).

Aucune donnée n'est inventée : seuls les champs fournis par l'utilisateur sont remplis, le reste est null.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from app.contracts.schema_registry import schema_version, validate
from app.core.errors import AppError, ErrorCode
from app.core.security import UrlSafety

AUTONOMY_DEFAULT = "review_before_sync"


def now_iso() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def build_intake(
    project_id: str,
    *,
    url: str | None = None,
    entity_name: str | None = None,
    description: str | None = None,
    location_hint: str | None = None,
    country: str | None = None,
    language: str | None = None,
    organization_type_hint: str = "unknown",
    limits_profile: str = "demo",
    autonomy: str = AUTONOMY_DEFAULT,
    goodbarber_app_ref: str | None = None,
) -> dict[str, Any]:
    urls = [UrlSafety.normalize(url)] if url else []
    doc: dict[str, Any] = {
        "schema_version": schema_version("project-intake"),
        "project_id": project_id,
        "created_at": now_iso(),
        "entity_name": entity_name,
        "description": description,
        "urls": urls,
        "references": [],
        "organization_type_hint": organization_type_hint,
        "location_hint": location_hint,
        "country": country,
        "language": language,
        "run_settings": {
            "mode": "live",
            "replay_run_id": None,
            "autonomy": autonomy,
            "limits_profile": limits_profile,
            "max_cost_usd": None,
            "goodbarber_app_ref": goodbarber_app_ref,
        },
    }
    check_intake(doc)
    return doc


def check_intake(doc: dict[str, Any]) -> None:
    errors = validate("project-intake", doc)
    if errors:
        raise AppError(ErrorCode.schema_validation, "project-intake invalide : " + " ; ".join(errors[:5]))
