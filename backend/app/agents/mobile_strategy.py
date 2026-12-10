"""Agent `mobile_strategy` (P08) : objectifs, parcours, fonctionnalités et archétype d'app, à partir du DNA.

Le service fournit les publics `aud_*`, les faits sélectionnés (budget de la policy), les types de rubriques
avec leur support GoodBarber (registre réel) et les sources open data du Source Registry. Il vérifie toutes
les références, crée les ids `obj_*` / `feat_*`, écarte toute fonctionnalité sans besoin utilisateur,
requalifie en `inferred` un objectif « observé » sans fait, et ramène en priorité basse une fonctionnalité
sans contenu disponible.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.agents.base import run_agent, untrusted
from app.agents.business_dna import AgentOutcome
from app.providers.base import ProviderCallContext
from app.providers.llm import LLMClient
from app.services import context_builder as cb
from app.services import converters
from app.services.capability_registry import CapabilityRegistry

ROLE = "mobile_strategy"


@dataclass
class StrategyInputs:
    project_id: str
    intake: dict[str, Any]
    dna: dict[str, Any]
    dna_ref: str
    registry: dict[str, Any]  # source-registry (sources open data)
    capabilities: CapabilityRegistry
    facts: list[dict[str, Any]]


def open_data_sources(registry: dict[str, Any]) -> list[dict[str, Any]]:
    return [s for s in registry["sources"] if s["source_type"] == "open_data" and s["status"] != "rejected"]


def _open_data_table(sources: list[dict[str, Any]]) -> str:
    lines = []
    for source in sources:
        dataset = (source.get("open_data") or {}).get("dataset_id") or source.get("display_name") or "?"
        lines.append(f"{source['source_id']} | {dataset} | {source.get('relevance_reason') or '—'}")
    return "\n".join(lines)


class MobileStrategyAgent:
    def __init__(self, llm: LLMClient, *, policy: dict[str, Any] | None = None) -> None:
        self.llm = llm
        self.policy = policy

    async def run(self, inputs: StrategyInputs, ctx: ProviderCallContext, *, version: int) -> AgentOutcome:
        dna = inputs.dna
        selection = cb.select_context(inputs.facts, budget_tokens=cb.budget_for(ROLE, self.policy))
        od_sources = open_data_sources(inputs.registry)
        known = converters.Known(
            facts=selection.ids,
            audiences={a["audience_id"] for a in dna["audiences"]},
            open_data_sources={s["source_id"] for s in od_sources},
        )
        audiences = (
            "\n".join(
                f"{a['audience_id']} | {a['label']} | {a['origin']} | besoins : {', '.join(a['needs'])}"
                f" | {a.get('reason') or 'observé'}"
                for a in dna["audiences"]
            )
            or "(aucun public identifié)"
        )

        def refs(ids: list[str]) -> list[str]:  # faits du DNA hors sélection : non cités au modèle
            return [selection.aliases[i] for i in ids if i in selection.aliases]

        entity = {**dna["entity"], "summary_fact_refs": refs(dna["entity"].get("summary_fact_refs") or [])}
        summary = {
            "entity": entity,
            "modules": {
                name: {
                    "status": m["status"],
                    "observed": [(o["field"], o["value"], refs(o["fact_refs"])) for o in m["observed"]],
                    "inferred": [
                        (o["field"], o["value"], o["reason"], refs(o["fact_refs"])) for o in m["inferred"]
                    ],
                }
                for name, m in dna["modules"].items()
            },
            "completeness": dna["coverage"]["module_completeness"],
            "gaps": dna["gaps"],
            "facts": selection.table,
        }
        variables = {
            "audiences": untrusted("publics du Business DNA", audiences),
            "dna_summary": untrusted("Business DNA", summary),
            "entity_name": dna["entity"]["primary_name"],
            "location_hint": inputs.intake.get("location_hint") or "non précisé",
            "open_data_sources": untrusted("sources open data qualifiées", _open_data_table(od_sources))
            if od_sources
            else "(aucune source open data qualifiée)",
            "organization_type": dna["entity"]["organization_type"],
            "section_types_with_support": inputs.capabilities.support_table(),
        }
        agent = await run_agent(
            ROLE,
            variables,
            llm=self.llm,
            ctx=ctx,
            semantic_check=lambda d: converters.check_mobile_strategy(selection.to_real(d), known),
        )
        strategy, warnings = converters.to_mobile_strategy(
            selection.to_real(agent.data),
            project_id=inputs.project_id,
            version=version,
            dna_ref=inputs.dna_ref,
            known=known,
        )
        return AgentOutcome(
            strategy, [selection.summary(), *warnings, *agent.violations[:10]], selection, agent
        )
