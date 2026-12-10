"""CostTracker : coût null si prix inconnu, appels non facturés, budget, run-metrics valide."""

from __future__ import annotations

import pytest

from app.contracts.schema_registry import validate
from app.core.costs import CostTracker
from app.core.errors import AppError, ErrorCode

PRICING = {
    "version": "2026-12-10",
    "llm_per_million_tokens_usd": {
        "model-known": {"input": 1.0, "output": 4.0},
        "model-null": {"input": None, "output": None},
    },
    "providers_per_call_usd": {"exa_search": {"price": 0.005}, "tavily_search": {"price": None}},
}


@pytest.fixture
def tracker() -> CostTracker:
    t = CostTracker()
    t.pricing = PRICING
    t.start_run("run_c", "prj_demo")
    return t


def test_known_prices_are_summed(tracker):
    tracker.record_llm("run_c", "extract", "model-known", 1_000_000, 250_000, 1200)
    tracker.record_provider("run_c", "discover", "exa_search", 2)
    tracker.record_provider("run_c", "sync", "goodbarber_read", 5)  # absent de la grille : non facturé
    snap = tracker.snapshot("run_c")
    assert snap["totals"]["cost_usd"] == pytest.approx(1.0 + 1.0 + 0.01)
    assert snap["totals"]["cost_breakdown"] == {"llm:model-known": 2.0, "exa_search": 0.01}
    assert validate("run-metrics", snap) == []


def test_unknown_price_gives_null_cost(tracker):
    tracker.record_llm("run_c", "extract", "model-null", 1000, 1000, 10)
    tracker.record_provider("run_c", "discover", "tavily_search")
    tracker.record_llm("run_c", "brand", "never-priced", 10, 10, 10)
    snap = tracker.snapshot("run_c")
    assert snap["totals"]["cost_usd"] is None
    assert all(step["cost_usd"] is None for step in snap["steps"])
    assert snap["steps"][1]["provider_calls"] == {"tavily_search": 1}


def test_budget_exceeded_raises(tracker):
    limit = tracker.limits["profiles"]["demo"]["run"]["max_cost_usd"]
    tracker.record_llm("run_c", "extract", "model-known", int(limit * 1_000_000) + 1, 0, 1)
    with pytest.raises(AppError) as exc:
        tracker.check_budget("run_c")
    assert exc.value.code == ErrorCode.budget_exceeded


def test_human_wait_is_excluded_from_machine_time(tracker):
    tracker.node_finished("run_c", "review", duration_ms=10, human_wait_ms=5)
    snap = tracker.snapshot("run_c")
    assert snap["totals"]["human_interventions"] == 1
    assert snap["steps"][0]["human_wait_ms"] == 5


def test_unknown_run_is_an_error():
    with pytest.raises(AppError):
        CostTracker().check_budget("run_missing")
