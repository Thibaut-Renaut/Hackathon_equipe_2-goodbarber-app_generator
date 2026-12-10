"""CostTracker : temps, appels et coût par run et par nœud ; budget du profil de limites ; run-metrics.

Prix lus dans config/pricing.json, jamais devinés :
- modèle ou appel présent avec un prix null (ou modèle absent) ⇒ coût inconnu ⇒ cost_usd null ;
- appel absent de providers_per_call_usd (ex. goodbarber_read, playwright_render) ⇒ non facturé (0).
Le budget (limits.json profiles.<profil>.run.max_cost_usd) porte sur la part connue du coût.
"""

from __future__ import annotations

import time
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any

from app.contracts.schema_registry import validate
from app.core.config import Settings, get_settings
from app.core.errors import AppError, ErrorCode


def _now() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


@dataclass
class _Step:
    node: str
    started_at: str = field(default_factory=_now)
    status: str = "completed"
    duration_ms: int = 0
    human_wait_ms: int = 0
    llm_calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    known_cost: float = 0.0
    cost_unknown: bool = False
    provider_calls: dict[str, int] = field(default_factory=dict)
    finished: bool = False


@dataclass
class _Run:
    project_id: str
    mode: str
    limits_profile: str
    started_at: str
    started_monotonic: float
    started_epoch: float = field(default_factory=time.time)
    steps: dict[str, _Step] = field(default_factory=dict)
    breakdown: dict[str, float] = field(default_factory=dict)
    human_interventions: int = 0
    finished_at: str | None = None


class CostTracker:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.pricing: dict[str, Any] = self.settings.config["pricing"]
        self.limits: dict[str, Any] = self.settings.config["limits"]
        self._runs: dict[str, _Run] = {}

    # -- cycle de vie -----------------------------------------------------------------------------

    def start_run(
        self, run_id: str, project_id: str, *, mode: str = "live", limits_profile: str = "demo"
    ) -> None:
        if limits_profile not in self.limits["profiles"]:
            raise AppError(ErrorCode.internal, f"Profil de limites inconnu : {limits_profile!r}", False)
        self._runs[run_id] = _Run(project_id, mode, limits_profile, _now(), time.monotonic())

    def is_started(self, run_id: str) -> bool:
        return run_id in self._runs

    def export_state(self, run_id: str) -> dict[str, Any]:
        """État sérialisable (JSON) d'un run, pour reprendre la mesure après une interruption (P04)."""
        run = self._run(run_id)
        data = asdict(run)
        data.pop("started_monotonic")
        return data

    def import_state(self, run_id: str, state: dict[str, Any]) -> None:
        """Restaure un run exporté : la durée totale reste mesurée depuis son démarrage réel."""
        data = dict(state)
        steps = {name: _Step(**step) for name, step in data.pop("steps", {}).items()}
        started_epoch = float(data.get("started_epoch") or time.time())
        data["started_monotonic"] = time.monotonic() - max(time.time() - started_epoch, 0.0)
        self._runs[run_id] = _Run(**{**data, "steps": steps})

    def finish_run(self, run_id: str) -> None:
        self._run(run_id).finished_at = _now()

    def _run(self, run_id: str) -> _Run:
        if run_id not in self._runs:
            raise AppError(ErrorCode.internal, f"Run non démarré dans CostTracker : {run_id}", False)
        return self._runs[run_id]

    def _step(self, run_id: str, node: str) -> _Step:
        run = self._run(run_id)
        return run.steps.setdefault(node, _Step(node))

    def node_finished(
        self, run_id: str, node: str, *, status: str = "completed", duration_ms: int, human_wait_ms: int = 0
    ) -> None:
        step = self._step(run_id, node)
        step.status, step.duration_ms, step.human_wait_ms, step.finished = (
            status,
            duration_ms,
            human_wait_ms,
            True,
        )
        if human_wait_ms:
            self._run(run_id).human_interventions += 1

    # -- enregistrement ---------------------------------------------------------------------------

    def _add_cost(self, run_id: str, step: _Step, key: str, cost: float | None) -> None:
        if cost is None:
            step.cost_unknown = True
            return
        step.known_cost += cost
        breakdown = self._run(run_id).breakdown
        breakdown[key] = breakdown.get(key, 0.0) + cost

    def record_llm(
        self, run_id: str, node: str, model: str, input_tokens: int, output_tokens: int, duration_ms: int
    ) -> None:
        step = self._step(run_id, node)
        step.llm_calls += 1
        step.input_tokens += input_tokens
        step.output_tokens += output_tokens
        if not step.finished:
            step.duration_ms += duration_ms
        price = self.pricing.get("llm_per_million_tokens_usd", {}).get(model) or {}
        if price.get("input") is None or price.get("output") is None:
            cost = None
        else:
            cost = (input_tokens * price["input"] + output_tokens * price["output"]) / 1_000_000
        self._add_cost(run_id, step, f"llm:{model}", cost)

    def record_provider(self, run_id: str, node: str, provider_call: str, count: int = 1) -> None:
        step = self._step(run_id, node)
        step.provider_calls[provider_call] = step.provider_calls.get(provider_call, 0) + count
        table = self.pricing.get("providers_per_call_usd", {})
        if provider_call not in table:
            return  # appel non facturé
        price = table[provider_call].get("price")
        self._add_cost(run_id, step, provider_call, None if price is None else price * count)

    # -- budget et métriques ----------------------------------------------------------------------

    def known_cost(self, run_id: str) -> float:
        return sum(s.known_cost for s in self._run(run_id).steps.values())

    def check_budget(self, run_id: str) -> None:
        run = self._run(run_id)
        limit = self.limits["profiles"][run.limits_profile]["run"]["max_cost_usd"]
        spent = self.known_cost(run_id)
        if limit is not None and spent > limit:
            raise AppError(
                ErrorCode.budget_exceeded, f"Budget du run dépassé : {spent:.4f} $ > {limit} $", False
            )

    def snapshot(self, run_id: str) -> dict[str, Any]:
        run = self._run(run_id)
        steps = []
        for s in run.steps.values():
            steps.append(
                {
                    "node": s.node,
                    "status": s.status,
                    "started_at": s.started_at,
                    "duration_ms": s.duration_ms,
                    "human_wait_ms": s.human_wait_ms,
                    "llm_calls": s.llm_calls,
                    "input_tokens": s.input_tokens,
                    "output_tokens": s.output_tokens,
                    "cost_usd": None if s.cost_unknown else round(s.known_cost, 6),
                    "provider_calls": dict(s.provider_calls),
                }
            )
        elapsed = int((time.monotonic() - run.started_monotonic) * 1000)
        human = sum(s.human_wait_ms for s in run.steps.values())
        unknown = any(s.cost_unknown for s in run.steps.values())
        metrics = {
            "schema_version": "2.0.0",
            "project_id": run.project_id,
            "run_id": run_id,
            "mode": run.mode,
            "limits_profile": run.limits_profile,
            "started_at": run.started_at,
            "finished_at": run.finished_at,
            "steps": steps,
            "totals": {
                "duration_ms": elapsed,
                "machine_duration_ms": max(elapsed - human, 0),
                "human_interventions": run.human_interventions,
                "llm_calls": sum(s["llm_calls"] for s in steps),
                "input_tokens": sum(s["input_tokens"] for s in steps),
                "output_tokens": sum(s["output_tokens"] for s in steps),
                "cost_usd": None if unknown else round(self.known_cost(run_id), 6),
                "cost_breakdown": {k: round(v, 6) for k, v in run.breakdown.items()},
            },
            "pricing_ref": str(self.pricing.get("version")),
        }
        errors = validate("run-metrics", metrics)
        if errors:
            raise AppError(
                ErrorCode.schema_validation, "run-metrics invalide : " + " ; ".join(errors[:3]), False
            )
        return metrics
