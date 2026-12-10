"""EventBus : événements de run (SSE du Studio), seq monotone par run, persistés en base et en JSONL.

data/runs/<run_id>/events.jsonl est la base du mode replay. `subscribe` rejoue d'abord ce qui est stocké
après `last_seq` (reprise Last-Event-ID), puis suit les nouveaux événements jusqu'à la fin du run.
"""

from __future__ import annotations

import asyncio
import json
import re
from collections import defaultdict
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.contracts.schema_registry import validate
from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.storage.models import EventRow

TERMINAL_TYPES = frozenset({"run_completed", "run_failed"})
_RUN_ID = re.compile(r"^run_[A-Za-z0-9_-]+$")


def _schema_version() -> str:
    schema = json.loads(
        (get_settings().schemas_dir / "workflow-event.schema.json").read_text(encoding="utf-8")
    )
    return schema["properties"]["schema_version"]["const"]


class EventBus:
    def __init__(self, session_factory: sessionmaker[Session], *, runs_dir: Path | None = None) -> None:
        self.sessions = session_factory
        self.runs_dir = runs_dir or get_settings().data_dir / "runs"
        self.schema_version = _schema_version()
        self._locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
        self._conditions: dict[str, asyncio.Condition] = defaultdict(asyncio.Condition)
        self._last_seq: dict[str, int] = {}

    def _next_seq(self, run_id: str) -> int:
        if run_id not in self._last_seq:
            with self.sessions() as session:
                self._last_seq[run_id] = (
                    session.scalar(select(func.max(EventRow.seq)).where(EventRow.run_id == run_id)) or 0
                )
        return self._last_seq[run_id] + 1

    async def publish(
        self,
        run_id: str,
        type: str,  # noqa: A002 (nom imposé par l'interface de la mission)
        node: str,
        message: str,
        *,
        artifact_ref: str | None = None,
        data: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        if not _RUN_ID.match(run_id):
            raise AppError(ErrorCode.internal, f"run_id invalide : {run_id!r}", False)
        async with self._locks[run_id]:
            seq = self._next_seq(run_id)
            event: dict[str, Any] = {
                "schema_version": self.schema_version,
                "run_id": run_id,
                "seq": seq,
                "ts": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
                "type": type,
                "node": node,
                "message": message[:500],
                "artifact_ref": artifact_ref,
            }
            if data is not None:
                event["data"] = data
            errors = validate("workflow-event", event)
            if errors:
                raise AppError(
                    ErrorCode.schema_validation, "Événement invalide : " + " ; ".join(errors[:3]), False
                )
            with self.sessions.begin() as session:
                session.add(
                    EventRow(run_id=run_id, seq=seq, ts=event["ts"], type=type, node=node, data=event)
                )
            path = self.runs_dir / run_id / "events.jsonl"
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(event, ensure_ascii=False) + "\n")
            self._last_seq[run_id] = seq
        condition = self._conditions[run_id]
        async with condition:
            condition.notify_all()
        return event

    def history(self, run_id: str, last_seq: int = 0) -> list[dict[str, Any]]:
        with self.sessions() as session:
            rows = session.scalars(
                select(EventRow)
                .where(EventRow.run_id == run_id, EventRow.seq > last_seq)
                .order_by(EventRow.seq)
            ).all()
            return [dict(r.data) for r in rows]

    async def subscribe(self, run_id: str, last_seq: int = 0) -> AsyncIterator[dict[str, Any]]:
        """Événements de seq > last_seq, dans l'ordre ; s'arrête après run_completed / run_failed."""
        seen = last_seq
        condition = self._conditions[run_id]
        while True:
            pending = self.history(run_id, seen)
            for event in pending:
                seen = event["seq"]
                yield event
                if event["type"] in TERMINAL_TYPES:
                    return
            async with condition:
                if self._last_seq.get(run_id, 0) <= seen:
                    await condition.wait()
