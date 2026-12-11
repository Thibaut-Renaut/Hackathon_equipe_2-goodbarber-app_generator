"""API des runs : projet → run → interruption → /approve → fin ; SSE avec reprise ; artefacts."""

from __future__ import annotations

import asyncio
import json

import httpx

from app.main import create_app
from tests.graph.fakes import BASE


async def _wait(client: httpx.AsyncClient, run_id: str, wanted: set[str]) -> dict:
    for _ in range(400):
        body = (await client.get(f"/api/runs/{run_id}")).json()
        if body["status"] in wanted:
            return body
        await asyncio.sleep(0.05)
    raise AssertionError(f"statut attendu {wanted}, obtenu {body['status']}")


async def test_api_run_lifecycle_with_approval(make_harness):
    h = await make_harness()
    app = create_app()
    app.state.runner = h.runner  # ASGITransport ne lance pas le lifespan : runner de test injecté
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        created = await client.post(
            "/api/projects", json={"url": BASE + "/", "name": "Hôtel Les Jardins du Golfe"}
        )
        assert created.status_code == 201
        project_id = created.json()["project_id"]
        started = await client.post("/api/runs", json={"project_id": project_id})
        assert started.status_code == 202
        run_id = started.json()["run_id"]

        waiting = await _wait(client, run_id, {"awaiting_approval", "failed"})
        assert waiting["status"] == "awaiting_approval" and waiting["interrupt"]["kind"] == "sync_approval"
        pending = (await client.get(f"/api/runs/{run_id}/scores")).json()
        assert pending["available"] is False and pending["run_status"] == "awaiting_approval"
        assert h.gb.writes == []
        conflict = await client.post(f"/api/runs/{run_id}/approve", json={"decision": "maybe"})
        assert conflict.status_code == 422

        approved = await client.post(
            f"/api/runs/{run_id}/approve", json={"decision": "approved", "reviewer": "qa"}
        )
        assert approved.status_code == 202
        done = await _wait(client, run_id, {"completed", "failed"})
        assert done["status"] == "completed"
        again = await client.post(f"/api/runs/{run_id}/approve", json={"decision": "approved"})
        assert again.status_code == 409

        scores = (await client.get(f"/api/runs/{run_id}/scores")).json()
        assert scores["available"] is True and scores["qa_report_ref"] == "qa_report:v1"
        assert 0 <= scores["readiness_score"] <= 100
        assert [a["axis_id"] for a in scores["axes"]] == [
            "visual_identity",
            "section_structure",
            "content_quality",
            "information_reliability",
            "navigation",
        ]
        assert all(a["checks"] and {"label", "score"} <= a.keys() for a in scores["axes"])
        assert {c["check_id"] for c in scores["other_checks"]} >= {"sync.remote_state_matches_plan"}
        assert (await client.get("/api/runs/run_inconnu/scores")).status_code == 404

        history = (await client.get(f"/api/runs/{run_id}/events/history")).json()
        assert history[0]["type"] == "run_started" and history[-1]["type"] == "run_completed"
        last = history[-3]["seq"]
        async with client.stream(
            "GET", f"/api/runs/{run_id}/events", headers={"Last-Event-ID": str(last)}
        ) as sse:
            lines = [line async for line in sse.aiter_lines() if line.startswith("data: ")]
        replayed = [json.loads(line[6:]) for line in lines]
        assert [e["seq"] for e in replayed] == [e["seq"] for e in history if e["seq"] > last]

        artifact = (await client.get(f"/api/projects/{project_id}/artifacts/app_blueprint/latest")).json()
        assert artifact["ref"] == "app_blueprint:v1" and artifact["data"]["sections"]
        missing = await client.get(f"/api/projects/{project_id}/artifacts/competitive_intelligence/latest")
        assert missing.status_code == 404


async def test_api_until_brand_then_export_and_demo_page(make_harness):
    h = await make_harness()
    app = create_app()
    app.state.runner = h.runner
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        demo = await client.get("/demo")
        assert demo.status_code == 307 and demo.headers["location"].endswith("/generate")
        assert (await client.get("/demo/legacy")).status_code == 200
        project_id = (await client.post("/api/projects", json={"url": BASE + "/"})).json()["project_id"]
        bad = await client.post("/api/runs", json={"project_id": project_id, "until": "nope"})
        assert bad.status_code == 422
        run_id = (
            await client.post("/api/runs", json={"project_id": project_id, "until": "brand_extraction"})
        ).json()["run_id"]
        stopped = await _wait(client, run_id, {"stopped", "failed"})
        assert stopped["status"] == "stopped" and "business_dna" not in stopped["refs"]
        data = (await client.get(f"/api/runs/{run_id}/export")).json()
        assert data["sources"] and data["brand_design"]["mobile_theme"]["colors"]["primary"]["value"]
        assert data["facts"] and all(f["evidence"] for f in data["facts"])
        assert data["documents"] and data["documents"][0]["markdown"]
        assert h.gb.writes == [] and "SECRET-PREVIEW-TOKEN" not in json.dumps(data)


async def test_api_project_without_url_and_platform_menu(make_harness):
    h = await make_harness()
    app = create_app()
    app.state.runner = h.runner
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.post("/api/projects", json={})).status_code == 422  # ni URL ni nom
        created = await client.post("/api/projects", json={"name": "Hôtel Les Jardins du Golfe"})
        assert created.status_code == 201
        platforms = (await client.get("/api/platforms")).json()
        assert "youtube.com" in platforms["social_profile"]
        started = await client.post(
            "/api/runs",
            json={
                "project_id": created.json()["project_id"],
                "until": "source_discovery",
                "excluded_platforms": ["YouTube.com", " x.com "],
            },
        )
        run = await _wait(client, started.json()["run_id"], {"stopped", "failed", "completed"})
        assert run["status"] == "stopped", run


async def test_api_studio_contract(make_harness):
    """ADR-089 — routes et formes attendues par le Studio de Thibaut (frontend/src/api/endpoints.ts)."""
    h = await make_harness()
    app = create_app()
    app.state.runner = h.runner
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        intake = {
            "schema_version": "2.0.0",
            "entity_name": "Hôtel Les Jardins du Golfe",
            "description": "Hôtel familial",
            "urls": [BASE + "/"],
            "run_settings": {"profile": "demo", "autonomy": "review_before_sync"},
        }
        created = await client.post("/api/projects", json=intake)
        assert created.status_code == 201
        project_id = created.json()["project_id"]
        run_id = (await client.post("/api/runs", json={"project_id": project_id})).json()["run_id"]
        waiting = await _wait(client, run_id, {"awaiting_approval", "failed"})
        assert waiting["status"] == "awaiting_approval"

        raw = await client.get(f"/api/projects/{project_id}/artifacts/app_blueprint/v1")
        assert raw.status_code == 200 and raw.json()["sections"]  # données brutes, sans enveloppe
        assert (
            await client.get(f"/api/projects/{project_id}/artifacts/app_blueprint/v99")
        ).status_code == 404
        dna = (await client.get(f"/api/projects/{project_id}/artifacts/business_dna/latest")).json()["data"]
        fact_id = next(iter(_fact_ids(dna)), None)
        if fact_id:
            fact = await client.get(f"/api/projects/{project_id}/facts/{fact_id}")
            assert fact.status_code == 200 and fact.json()["fact_id"] == fact_id
        assert (await client.get(f"/api/projects/{project_id}/facts/fact_nope")).status_code == 404
        assert (await client.get(f"/api/projects/{project_id}/assets/asset_nope")).status_code == 404
        shot = await client.get(f"/api/projects/{project_id}/artifacts/goodbarber_sync_plan/v1/screenshots/0")
        assert shot.status_code == 404  # aucun aperçu capturé avant l'écriture

        approved = await client.post(f"/api/runs/{run_id}/approve", json={"review_id": "rev_x"})
        assert approved.status_code == 202 and approved.json()["decision"] == "approved"
        done = await _wait(client, run_id, {"completed", "failed"})
        assert done["status"] == "completed"
        async with client.stream("GET", f"/api/runs/{run_id}/events?last_seq=1") as sse:
            seqs = [
                json.loads(line[6:])["seq"] async for line in sse.aiter_lines() if line.startswith("data: ")
            ]
        assert seqs and min(seqs) > 1


def _fact_ids(value):
    if isinstance(value, str) and value.startswith("fact_"):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from _fact_ids(v)
    elif isinstance(value, list):
        for v in value:
            yield from _fact_ids(v)
