"""PipelineRunner — point d'entrée unique (API et CLI) : projet, démarrage, reprise, approbation.

Un run = un thread LangGraph (thread_id = run_id) sur un checkpointer SQLite : un run interrompu (approbation,
--until, coupure) reprend depuis son dernier checkpoint, sans refaire les nœuds déjà terminés ; les effets de
bord GoodBarber sont en plus protégés par le journal `sync_operations` (idempotence).
"""

from __future__ import annotations

import dataclasses
from dataclasses import dataclass
from typing import Any

from langgraph.types import Command

from app.core.errors import AppError, ErrorCode
from app.core.ids import new_id
from app.graph.build import build_graph
from app.graph.nodes import PipelineDeps, PipelineNodes
from app.graph.state import RunOptions
from app.services.intake import build_intake
from app.storage.models import Run, utcnow


@dataclass
class RunStatus:
    run_id: str
    project_id: str
    status: str  # running | awaiting_approval | stopped | completed | rejected | failed
    next_nodes: list[str]
    interrupt: dict[str, Any] | None
    refs: dict[str, str]
    error: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        return self.__dict__.copy()


class PipelineRunner:
    def __init__(self, deps: PipelineDeps, checkpointer: Any) -> None:
        self.deps = deps
        self.checkpointer = checkpointer
        self.nodes = PipelineNodes(deps)

    def _graph(self, until: str | None = None):  # noqa: ANN202
        return build_graph(self.nodes, self.checkpointer, interrupt_after=[until] if until else None)

    @staticmethod
    def _config(run_id: str) -> dict[str, Any]:
        return {"configurable": {"thread_id": run_id}, "recursion_limit": 100}

    def create_project(
        self, *, url: str | None, name: str | None = None, profile: str = "demo", **fields: Any
    ) -> tuple[str, str]:
        project_id = new_id("prj")
        intake = build_intake(project_id, url=url, entity_name=name, limits_profile=profile, **fields)
        return project_id, self.deps.store.save(project_id, "project_intake", intake, status="approved")

    def _set_run(self, run_id: str, **values: Any) -> None:
        with self.deps.sessions.begin() as session:
            row = session.get(Run, run_id)
            for key, value in values.items():
                setattr(row, key, value)

    async def start(self, project_id: str, *, options: RunOptions | None = None) -> RunStatus:
        run_id, state, until = await self.prepare(project_id, options=options)
        return await self._drive(run_id, state, until)

    async def prepare(
        self, project_id: str, *, options: RunOptions | None = None
    ) -> tuple[str, dict[str, Any], str | None]:
        """Crée le run (ligne SQLite, CostTracker, run_started) sans l'exécuter : l'API lance `drive` en
        tâche."""
        intake_ref = self.deps.store.latest(project_id, "project_intake")
        if intake_ref is None:
            raise AppError(ErrorCode.not_found, f"Projet sans intake : {project_id}", False)
        intake = self.deps.store.load(intake_ref, project_id)
        run_id = new_id("run")
        with self.deps.sessions.begin() as session:
            session.add(
                Run(
                    run_id=run_id,
                    project_id=project_id,
                    mode=intake["run_settings"]["mode"],
                    limits_profile=intake["run_settings"]["limits_profile"],
                    status="running",
                )
            )
        options = {
            "gap_filler": True,
            "review_dna": intake["run_settings"]["autonomy"] == "review_each_stage",
            "review_blueprint": False,
            "capture_preview": True,
            "until": None,
            **(options or {}),
        }
        self.deps.cost.start_run(
            run_id,
            project_id,
            mode=intake["run_settings"]["mode"],
            limits_profile=intake["run_settings"]["limits_profile"],
        )
        await self.deps.events.publish(
            run_id,
            "run_started",
            "pipeline",
            f"Run démarré pour {project_id}",
            data={"project_id": project_id},
        )
        state = {
            "project_id": project_id,
            "run_id": run_id,
            "options": options,
            "refs": {"project_intake": intake_ref},
            "warnings": [],
            "errors": [],
            "approval": None,
            "stopped_at": None,
            "status": "running",
        }
        return run_id, state, options.get("until")

    async def drive(self, run_id: str, state: dict[str, Any], until: str | None) -> RunStatus:
        return await self._drive(run_id, state, until)

    async def resume(self, run_id: str, decision: dict[str, Any] | None = None) -> RunStatus:
        """Reprend un run : avec `decision` si un nœud attend un humain, sinon depuis le dernier
        checkpoint."""
        graph = self._graph()
        snapshot = await graph.aget_state(self._config(run_id))
        if not snapshot.values:
            raise AppError(ErrorCode.not_found, f"Run inconnu : {run_id}", False)
        if not snapshot.next:
            return self._status(run_id, snapshot)  # déjà terminé : aucune opération rejouée
        pending = self._pending_interrupt(snapshot)
        if pending is not None and decision is None:
            return self._status(run_id, snapshot)
        self._set_run(run_id, status="running")
        payload = Command(resume=decision) if pending is not None else None
        return await self._drive(run_id, payload, (snapshot.values.get("options") or {}).get("until"))

    async def status(self, run_id: str) -> RunStatus:
        snapshot = await self._graph().aget_state(self._config(run_id))
        with self.deps.sessions() as session:
            row = session.get(Run, run_id)
        if row is not None and row.status == "running" and snapshot.values:
            # exécution en cours : le checkpoint intermédiaire a des nœuds « next » sans être arrêté
            return dataclasses.replace(self._status(run_id, snapshot), status="running")
        if not snapshot.values:  # run créé mais aucun checkpoint encore écrit
            if row is None:
                raise AppError(ErrorCode.not_found, f"Run inconnu : {run_id}", False)
            return RunStatus(
                run_id=run_id,
                project_id=row.project_id,
                status=row.status,
                next_nodes=[],
                interrupt=None,
                refs={},
            )
        return self._status(run_id, snapshot)

    @staticmethod
    def _pending_interrupt(snapshot: Any) -> dict[str, Any] | None:
        for task in snapshot.tasks or ():
            for item in getattr(task, "interrupts", ()) or ():
                return item.value if isinstance(item.value, dict) else {"value": item.value}
        return None

    def _status(self, run_id: str, snapshot: Any, error: dict[str, Any] | None = None) -> RunStatus:
        values = snapshot.values
        pending = self._pending_interrupt(snapshot)
        if error:
            status = "failed"
        elif pending is not None:
            status = "awaiting_approval"
        elif snapshot.next:
            status = "stopped"
        else:
            status = values.get("status") or "completed"
        return RunStatus(
            run_id=run_id,
            project_id=values["project_id"],
            status=status,
            next_nodes=list(snapshot.next),
            interrupt=pending,
            refs=dict(values.get("refs") or {}),
            error=error,
        )

    async def _drive(self, run_id: str, payload: Any, until: str | None) -> RunStatus:
        graph = self._graph(until)
        config = self._config(run_id)
        error = None
        try:
            await graph.ainvoke(payload, config)
        except AppError as exc:
            error = exc.to_dict()
        snapshot = await graph.aget_state(config)
        result = self._status(run_id, snapshot, error)
        if result.status == "failed":
            self._set_run(run_id, status="failed", finished_at=utcnow())
            await self.deps.events.publish(
                run_id,
                "run_failed",
                "pipeline",
                (error or {}).get("message", "échec")[:500],
                data={"code": (error or {}).get("code")},
            )
        elif result.status in ("completed", "rejected"):
            self._set_run(run_id, status=result.status, finished_at=utcnow())
            await self.deps.events.publish(
                run_id,
                "run_completed",
                "pipeline",
                f"Run terminé ({result.status})",
                artifact_ref=result.refs.get("run_metrics"),
            )
        else:
            self._set_run(run_id, status=result.status)
        return result
