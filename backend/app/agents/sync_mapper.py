"""Agent `sync_mapper` (P09) : mapping GoodBarber des éléments que les règles n'ont pas mappés.

Le service lui donne uniquement les capacités exécutables du registre (input_schema réel), le résumé de
l'état distant et les éléments en attente (données du blueprint, non fiables). La vérification complète de
sa sortie est faite par `SyncPlanner.merge_agent` ; `check_sync_mapping` ne sert qu'à la réparation unique
(capacité inconnue, élément inconnu, JSON illisible), les erreurs restantes sont rejetées par le service.
"""

from __future__ import annotations

import json
from typing import Any

from app.agents.base import AgentRun, run_agent, untrusted
from app.providers.base import ProviderCallContext
from app.providers.llm import LLMClient
from app.services.capability_registry import CapabilityRegistry
from app.services.sync_planner import PendingElement

ROLE = "sync_mapper"
_BODY_LIMIT = 600


def check_sync_mapping(data: dict[str, Any], registry: CapabilityRegistry, elements: set[str]) -> list[str]:
    errors: list[str] = []
    for i, m in enumerate(data["mappings"]):
        if m["blueprint_element"].split(":", 1)[0] not in elements:
            errors.append(f"mappings[{i}] : élément inconnu « {m['blueprint_element']} »")
        errors += [
            f"mappings[{i}] : capability_id inconnu « {c} »"
            for c in m["capability_ids"]
            if not registry.executable(c)
        ]
    for i, op in enumerate(data["operations"]):
        if not registry.executable(op["capability_id"]):
            errors.append(
                f"operations[{i}] : capability_id hors registre exécutable « {op['capability_id']} »"
            )
        if op["target_element"].split(":", 1)[0] not in elements:
            errors.append(f"operations[{i}] : target_element inconnu « {op['target_element']} »")
        try:
            if not isinstance(json.loads(op["arguments_json"]), dict):
                errors.append(f"operations[{i}] : arguments_json doit être un objet JSON")
        except json.JSONDecodeError as exc:
            errors.append(f"operations[{i}] : arguments_json illisible ({exc.msg})")
    return errors


def _elements_table(pending: list[PendingElement]) -> str:
    lines = []
    for p in pending:
        values = {
            **p.values,
            "contents": [
                {**c, "body": (c.get("body") or "")[:_BODY_LIMIT] or None}
                for c in p.values.get("contents", [])
            ],
            "raison_non_mappé": p.reason,
        }
        lines.append(f"{p.element} | {p.kind} | {json.dumps(values, ensure_ascii=False)}")
    return "\n".join(lines)


async def run_sync_mapper(
    *,
    llm: LLMClient,
    ctx: ProviderCallContext,
    registry: CapabilityRegistry,
    pending: list[PendingElement],
    remote_sections: list[dict[str, Any]],
    app_name: str | None,
) -> AgentRun:
    remote = (
        "\n".join(f"{s.get('name')} | {s.get('section_type')}" for s in remote_sections)
        or "(état distant non relu ou vide)"
    )
    variables = {
        "app_ref": f"« {app_name} » (app de test)" if app_name else "app de test",
        "capabilities": registry.capability_table(),
        "remote_snapshot": untrusted("rubriques GoodBarber existantes (nom | type)", remote),
        "blueprint_elements": untrusted("éléments du blueprint à mapper", _elements_table(pending)),
    }
    elements = {p.element for p in pending}
    return await run_agent(
        ROLE,
        variables,
        llm=llm,
        ctx=ctx,
        semantic_check=lambda d: check_sync_mapping(d, registry, elements),
    )
