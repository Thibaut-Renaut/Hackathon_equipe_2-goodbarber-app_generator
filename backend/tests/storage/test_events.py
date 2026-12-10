"""EventBus : seq monotone, persistance JSONL, reprise depuis last_seq, suivi en direct."""

from __future__ import annotations

import asyncio
import json

import pytest

from app.core.errors import AppError
from app.core.events import EventBus


@pytest.fixture
def bus(sessions, tmp_path) -> EventBus:
    return EventBus(sessions, runs_dir=tmp_path / "runs")


async def test_seq_is_monotonic_and_persisted(bus, tmp_path):
    for i in range(3):
        event = await bus.publish("run_t1", "node_started", "collecte", f"étape {i}", data={"i": i})
        assert event["seq"] == i + 1
    lines = (tmp_path / "runs" / "run_t1" / "events.jsonl").read_text(encoding="utf-8").splitlines()
    assert [json.loads(line)["seq"] for line in lines] == [1, 2, 3]
    # Un nouveau bus (redémarrage) reprend la numérotation depuis la base.
    other = EventBus(bus.sessions, runs_dir=tmp_path / "runs")
    assert (await other.publish("run_t1", "warning", "collecte", "suite"))["seq"] == 4


async def test_resume_from_last_seq(bus):
    for i in range(4):
        await bus.publish("run_t2", "node_completed", "n", f"e{i}")
    await bus.publish("run_t2", "run_completed", "graph", "fin")
    got = [e["seq"] async for e in bus.subscribe("run_t2", last_seq=2)]
    assert got == [3, 4, 5]


async def test_live_subscription_until_run_end(bus):
    received: list[str] = []

    async def consume():
        async for event in bus.subscribe("run_t3"):
            received.append(event["type"])

    task = asyncio.create_task(consume())
    await asyncio.sleep(0)
    await bus.publish("run_t3", "run_started", "graph", "début")
    await bus.publish("run_t3", "cost_update", "graph", "coût", data={"cost_usd": 0.01})
    await bus.publish("run_t3", "run_completed", "graph", "fin")
    await asyncio.wait_for(task, timeout=2)
    assert received == ["run_started", "cost_update", "run_completed"]


async def test_invalid_event_is_refused(bus):
    with pytest.raises(AppError):
        await bus.publish("run_t4", "not_a_type", "n", "x")
    with pytest.raises(AppError):
        await bus.publish("run_t4", "warning", "n", "x", data={"nested": {"no": 1}})
    assert bus.history("run_t4") == []
