"""Construction du graphe LangGraph (topologie DÉFINITIVE, docs/ARCHITECTURE.md §4, ADR-046).

intake → goodbarber_capabilities → source_discovery → crawl_plan → crawl → mechanical_extraction
  ├─► semantic_extraction → consolidation → gap_filler* → business_dna → review_dna* ─┐
  └─► brand_extraction ───────────────────────────────────────────────────────────────┤
mobile_strategy ◄───────────────────────────────────────────────────────────────────────┘
  → content_architecture → app_architect → review_blueprint* → sync_planner → sync_approval (INTERRUPT)
  → goodbarber_sync (si approuvé) → qa → report
* nœuds optionnels : toujours présents, ils ne font rien quand l'option est désactivée (trace « désactivé »).
La branche charte part après l'extraction mécanique (elle a besoin de l'inventaire des médias : logo).
"""

from __future__ import annotations

from typing import Any

from langgraph.graph import END, START, StateGraph

from app.core.errors import AppError, ErrorCode
from app.graph.nodes import PipelineNodes
from app.graph.policies import check_policies
from app.graph.state import PipelineState

LINEAR = [
    "intake",
    "goodbarber_capabilities",
    "source_discovery",
    "crawl_plan",
    "crawl",
    "mechanical_extraction",
]
EXTRACTION_BRANCH = ["semantic_extraction", "consolidation", "gap_filler", "business_dna", "review_dna"]
BRAND_BRANCH = ["brand_extraction"]
AFTER_JOIN = [
    "mobile_strategy",
    "content_architecture",
    "app_architect",
    "review_blueprint",
    "sync_planner",
    "sync_approval",
]
TAIL = ["goodbarber_sync", "qa", "report"]
NODE_ORDER = LINEAR + EXTRACTION_BRANCH + BRAND_BRANCH + AFTER_JOIN + TAIL
OPTIONAL_NODES = ("gap_filler", "review_dna", "review_blueprint")


def _after_approval(state: PipelineState) -> str:
    approval = state.get("approval") or {}
    return "goodbarber_sync" if approval.get("decision") == "approved" else "qa"


def build_graph(nodes: PipelineNodes, checkpointer: Any = None, *, interrupt_after: list[str] | None = None):  # noqa: ANN201
    missing = check_policies(nodes.d.guard)
    if missing:
        raise AppError(
            ErrorCode.policy_denied, f"Nœuds sans policy dans config/tool_policies.json : {missing}", False
        )
    graph = StateGraph(PipelineState)
    for name in NODE_ORDER:
        graph.add_node(name, getattr(nodes, name))
    chain = [START, *LINEAR]
    for a, b in zip(chain, chain[1:], strict=False):
        graph.add_edge(a, b)
    graph.add_edge("mechanical_extraction", EXTRACTION_BRANCH[0])
    graph.add_edge("mechanical_extraction", BRAND_BRANCH[0])
    for a, b in zip(EXTRACTION_BRANCH, EXTRACTION_BRANCH[1:], strict=False):
        graph.add_edge(a, b)
    graph.add_edge([EXTRACTION_BRANCH[-1], BRAND_BRANCH[-1]], AFTER_JOIN[0])  # jonction des deux branches
    for a, b in zip(AFTER_JOIN, AFTER_JOIN[1:], strict=False):
        graph.add_edge(a, b)
    graph.add_conditional_edges(
        "sync_approval", _after_approval, {"goodbarber_sync": "goodbarber_sync", "qa": "qa"}
    )
    graph.add_edge("goodbarber_sync", "qa")
    graph.add_edge("qa", "report")
    graph.add_edge("report", END)
    return graph.compile(checkpointer=checkpointer, interrupt_after=interrupt_after or None)
