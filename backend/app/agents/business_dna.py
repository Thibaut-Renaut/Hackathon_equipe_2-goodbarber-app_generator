"""Agent `business_dna` (P08) : consolide les faits sourcés en Business DNA modulaire (12 modules).

Le service choisit les faits envoyés (context_builder, budget de la policy du nœud), vérifie chaque
référence (converters.check_business_dna, renvoyée une fois au modèle par run_agent), crée les ids `aud_*` /
`ctr_*`, calcule la complétude et ajoute les lacunes que l'agent n'a pas signalées. Les contradictions déjà
détectées par le système (faits portant un `contradiction_group_id`) sont toujours conservées.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from app.agents.base import AgentRun, run_agent, untrusted
from app.providers.base import ProviderCallContext
from app.providers.llm import LLMClient
from app.services import context_builder as cb
from app.services import converters

ROLE = "business_dna"


@dataclass
class DnaInputs:
    project_id: str
    intake: dict[str, Any]
    registry: dict[str, Any]  # source-registry (résolution d'entité, nombre de sources)
    facts: list[dict[str, Any]]  # tous les faits du projet (la sélection est faite ici)
    document_count: int
    unresolved_gaps: list[dict[str, Any]] = field(default_factory=list)  # lacunes laissées par le gap filler
    unresolved_questions: list[str] = field(default_factory=list)  # leurs questions (config/gap_filler.json)


@dataclass
class AgentOutcome:
    artifact: dict[str, Any]
    warnings: list[str]
    selection: cb.Selection
    run: AgentRun


def system_contradictions(facts: list[dict[str, Any]]) -> dict[str, list[str]]:
    groups: dict[str, list[str]] = {}
    for fact in facts:
        group = fact.get("contradiction_group_id")
        if group and fact["verification_status"] != "rejected":
            groups.setdefault(group, []).append(fact["fact_id"])
    return {g: ids for g, ids in groups.items() if len(ids) >= 2}


class BusinessDnaAgent:
    def __init__(self, llm: LLMClient, *, policy: dict[str, Any] | None = None) -> None:
        self.llm = llm
        self.policy = policy

    async def run(self, inputs: DnaInputs, ctx: ProviderCallContext, *, version: int) -> AgentOutcome:
        selection = cb.select_context(
            inputs.facts,
            budget_tokens=cb.budget_for(ROLE, self.policy),
            columns=("fact_id", "family", "predicate", "value", "source", "confidence"),
        )
        known = converters.Known(facts=selection.ids)
        groups = {
            g: [i for i in ids if i in selection.ids]
            for g, ids in system_contradictions(inputs.facts).items()
        }
        groups = {g: ids for g, ids in groups.items() if len(ids) >= 2}
        intake = inputs.intake
        variables = {
            "entity_name": intake.get("entity_name") or inputs.registry["entity_resolution"]["primary_name"],
            "fact_count": len(selection.facts),
            "facts_table": untrusted("faits extraits des sources", selection.table),
            "known_contradictions": "\n".join(
                f"{g} : {', '.join(selection.aliases[i] for i in ids)}" for g, ids in groups.items()
            )
            or "(aucune)",
            "location_hint": intake.get("location_hint") or "non précisé",
            "organization_type_hint": intake.get("organization_type_hint") or "unknown",
        }
        agent = await run_agent(
            ROLE,
            variables,
            llm=self.llm,
            ctx=ctx,
            semantic_check=lambda d: converters.check_business_dna(selection.to_real(d), known),
        )
        dna, warnings = converters.to_business_dna(
            selection.to_real(agent.data),
            project_id=inputs.project_id,
            version=version,
            known=known,
            registry=inputs.registry,
            documents=inputs.document_count,
            total_facts=len(inputs.facts),
            system_contradictions=groups,
            extra_gaps=inputs.unresolved_gaps,
            extra_questions=inputs.unresolved_questions,
            fact_validity={
                f["fact_id"]: (f.get("valid_from"), f.get("valid_to"))
                for f in inputs.facts
                if f.get("valid_from") or f.get("valid_to")
            },
        )
        return AgentOutcome(dna, [selection.summary(), *warnings, *agent.violations[:10]], selection, agent)
