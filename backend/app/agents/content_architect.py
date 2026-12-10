"""Agent `content_architect` (P08) : contenus structurés (existing / adapted / generated_proposal).

Le service choisit les rubriques visées (stratégie, rubriques alimentables par GoodBarber d'abord), les faits
et extraits de documents dans le budget de la policy, et ne propose que les médias réutilisables (jamais
`restricted` / `not_reusable`). Il vérifie les références, structure événements / offres / lieux et applique
le contrôle heuristique : un nombre, une date ou un nom propre absent des faits fournis ⇒ `needs_review` +
avertissement ; un prix absent des faits est retiré.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from app.agents.base import run_agent, untrusted
from app.agents.business_dna import AgentOutcome
from app.core.errors import AppError, ErrorCode
from app.providers.base import ProviderCallContext
from app.providers.llm import LLMClient
from app.services import context_builder as cb
from app.services import converters
from app.services.capability_registry import CapabilityRegistry

ROLE = "content_architect"
NODE = "content_architecture"


@dataclass
class ContentInputs:
    project_id: str
    intake: dict[str, Any]
    dna: dict[str, Any]
    strategy: dict[str, Any]
    inventory: dict[str, Any]
    capabilities: CapabilityRegistry
    facts: list[dict[str, Any]]
    documents: list[dict[str, Any]]
    texts: dict[str, str]  # document_id -> markdown


def target_sections(strategy: dict[str, Any], capabilities: CapabilityRegistry) -> list[str]:
    """Types de rubriques candidats de la stratégie ; ceux que GoodBarber sait alimenter d'abord."""
    candidates = list(
        dict.fromkeys(t for f in strategy["feature_recommendations"] for t in f["section_type_candidates"])
    )
    automatable = [t for t in candidates if capabilities.content_automatable(t)]
    return automatable + [t for t in candidates if t not in automatable]


def _sections_table(strategy: dict[str, Any], sections: list[str]) -> str:
    objectives = {o["objective_id"]: o["objective"] for o in strategy["objectives"]}
    lines = []
    for section in sections:
        features = [f for f in strategy["feature_recommendations"] if section in f["section_type_candidates"]]
        goals = list(
            dict.fromkeys(objectives[r] for f in features for r in f["objective_refs"] if r in objectives)
        )
        lines.append(
            f"{section} | {'; '.join(goals) or '—'} | "
            + "; ".join(f"{f['feature']} (contenu : {f['content_available']})" for f in features)
        )
    return "\n".join(lines)


class ContentArchitectAgent:
    def __init__(self, llm: LLMClient, *, policy: dict[str, Any] | None = None) -> None:
        self.llm = llm
        self.policy = policy

    async def run(self, inputs: ContentInputs, ctx: ProviderCallContext, *, version: int) -> AgentOutcome:
        dna = inputs.dna
        selection = cb.select_context(
            inputs.facts,
            budget_tokens=cb.budget_for(NODE, self.policy),
            columns=("fact_id", "family", "predicate", "value", "document"),
        )
        assets = cb.reusable_assets(inputs.inventory["assets"])
        known = converters.Known(
            facts=selection.ids,
            documents={d["document_id"] for d in inputs.documents},
            assets={a["asset_id"] for a in assets},
        )
        sections = target_sections(inputs.strategy, inputs.capabilities)
        excerpts = cb.document_excerpts(
            inputs.documents, inputs.texts, budget_tokens=cb.budget_for(NODE, self.policy, "excerpts")
        )
        tone = [o["value"] for o in dna["modules"].get("brand_personality_and_voice", {}).get("observed", [])]
        language = (
            inputs.intake.get("language")
            or next((d["language"] for d in inputs.documents if d.get("language")), None)
            or "fr"
        )
        variables = {
            "assets": untrusted("médias réutilisables du site", cb.assets_table(assets)),
            "document_excerpts": untrusted("pages collectées", excerpts),
            "entity_name": dna["entity"]["primary_name"],
            "facts_table": untrusted("faits extraits", selection.table),
            "language": language,
            "target_sections": untrusted(
                "rubriques visées par la stratégie", _sections_table(inputs.strategy, sections)
            )
            if sections
            else "news | — | (aucune rubrique proposée par la stratégie)",
            "tone_of_voice": untrusted("ton observé", "; ".join(str(t) for t in tone))
            if tone
            else "non déterminé",
        }
        agent = await run_agent(
            ROLE,
            variables,
            llm=self.llm,
            ctx=ctx,
            semantic_check=lambda d: converters.check_content_items(selection.to_real(d), known),
        )
        fact_text = "\n".join(
            [
                dna["entity"]["primary_name"],
                *(json.dumps(f["value"], ensure_ascii=False) for f in selection.facts),
            ]
        )
        package, warnings = converters.to_content_package(
            selection.to_real(agent.data),
            project_id=inputs.project_id,
            version=version,
            known=known,
            fact_text=fact_text,
            doc_text=excerpts,
            language=language,
            target_sections=sections,
        )
        if not package["items"]:
            raise AppError(ErrorCode.invalid_llm_output, "Aucun contenu exploitable produit", False)
        return AgentOutcome(
            package, [selection.summary(), *warnings, *agent.violations[:10]], selection, agent
        )
