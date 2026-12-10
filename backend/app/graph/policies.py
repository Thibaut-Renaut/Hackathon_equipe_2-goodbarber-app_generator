"""Lien node_id → PolicyGuard : chaque appel externe d'un nœud passe par son ProviderCallContext.

Les policies sont lues dans config/tool_policies.json (jamais redéfinies ici). Un nœud qui appelle un outil
sans policy est refusé par la PolicyGuard (`policy_denied`) ; `check_policies` le détecte dès la construction.
"""

from __future__ import annotations

from app.core.costs import CostTracker
from app.core.policy import PolicyGuard
from app.providers.base import ProviderCallContext

# Nœuds qui appellent des outils externes (LLM, crawl, navigateur, GoodBarber) : policy obligatoire.
NODES_WITH_TOOLS = (
    "crawl_plan",
    "crawl",
    "semantic_extraction",
    "brand_extraction",
    "business_dna",
    "mobile_strategy",
    "content_architecture",
    "app_architect",
    "sync_planner",
    "goodbarber_sync",
    "qa",
)


def check_policies(guard: PolicyGuard) -> list[str]:
    return [node for node in NODES_WITH_TOOLS if guard.policy(node) is None]


def call_context(
    node_id: str, run_id: str, cost: CostTracker, registry_domains: frozenset[str]
) -> ProviderCallContext:
    return ProviderCallContext(run_id=run_id, node_id=node_id, registry_domains=registry_domains, cost=cost)
