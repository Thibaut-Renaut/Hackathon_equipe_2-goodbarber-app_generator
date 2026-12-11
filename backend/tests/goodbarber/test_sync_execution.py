"""P09 — exécution approuvée, idempotente, vérifiée ; arrêt sur état distant ambigu (GoodBarber du spike)."""

from __future__ import annotations

import json
from typing import Any

import pytest

from app.contracts.schema_registry import validate
from app.core.errors import AppError, ErrorCode
from app.services.sync_executor import SyncExecutor
from app.services.sync_planner import CATEGORY_MARKER, SyncPlanner, flatten_values
from tests.goodbarber.conftest import (
    PROJECT_ID,
    Env,
    InvisibleWrites,
    blueprint,
    contents,
    project_sessions,
)


async def _plan(env: Env, *, approved: bool = True) -> dict[str, Any]:
    ctx = env.ctx("sync_planner")
    values = {
        f: flatten_values(await env.gb.get_values(f, ctx))
        for f in ("colors.apply_palette", "preview_icon.update_name", "general.update_design")
    }
    planner = SyncPlanner(env.registry)
    draft = planner.build(
        project_id=PROJECT_ID,
        version=1,
        blueprint=blueprint(),
        blueprint_ref="app_blueprint:v1",
        registry_ref="goodbarber_capabilities:v1",
        contents=contents(),
        remote_sections=await env.gb.list_sections(ctx),
        snapshot_path=None,
        remote_values=values,
    )
    section = {"type": "GBModuleTypeArticle", "title": "Réserver", "published": True}
    article = {
        "type": "article",
        "title": "Comment réserver",
        "category_ids": [{CATEGORY_MARKER: "sec_booking"}],
        "status": "draft",
    }
    planner.merge_agent(
        draft,
        {
            "mappings": [
                {
                    "blueprint_element": "sec_booking",
                    "mapping_status": "approximate",
                    "capability_ids": ["cap_content_add_section", "cap_mcp_content_add"],
                    "chosen_alternative": "rubrique articles",
                    "rationale": "réservation expliquée en article",
                }
            ],
            "operations": [
                {
                    "order": 1,
                    "capability_id": "cap_content_add_section",
                    "target_element": "sec_booking",
                    "arguments_json": json.dumps(section),
                    "depends_on_orders": [],
                    "expected_effect": "Rubrique « Réserver » créée",
                },
                {
                    "order": 2,
                    "capability_id": "cap_mcp_content_add",
                    "target_element": "sec_booking:1",
                    "arguments_json": json.dumps(article),
                    "depends_on_orders": [1],
                    "expected_effect": "Article « Comment réserver » en brouillon",
                },
            ],
            "manual_checklist": [],
        },
    )
    plan = planner.finalize(draft)
    assert plan["status"] == "awaiting_approval" and not plan["rejected_proposals"]
    if approved:
        plan = {
            **plan,
            "status": "approved",
            "approval": {"validation_decision_ref": "val_01JH0000000000000000000000"},
            "operations": [{**o, "status": "approved"} for o in plan["operations"]],
        }
    return plan


def _executor(env: Env, sessions: Any = None) -> SyncExecutor:
    executor = SyncExecutor(
        gateway=env.gb, sessions=sessions or env.sessions, paths=env.paths, project_id=PROJECT_ID
    )
    executor.category_poll_delay_s = 0
    return executor


async def _noop(_event: dict[str, Any]) -> None:
    return None


async def test_write_without_approval_is_refused(env: Env):
    plan = await _plan(env, approved=False)
    with pytest.raises(AppError) as exc:
        await _executor(env).execute(plan, env.ctx("goodbarber_sync"), _noop)
    assert exc.value.code == ErrorCode.policy_denied
    assert env.gb.writes == []


async def test_approved_plan_is_written_verified_and_drafts_stay_drafts(env: Env):
    plan = await _plan(env)
    done = await _executor(env).execute(plan, env.ctx("goodbarber_sync"), _noop)
    failed = [
        (o["target_element"], o["result"].get("error_message"))
        for o in done["operations"]
        if o["status"] != "verified"
    ]
    assert done["status"] == "verified", failed
    assert "sec_booking" in done["remote_id_map"]
    created = next(a for a in env.gb.articles if a["title"] == "Comment réserver")
    assert created["status"] == "draft"
    new_section = int(done["remote_id_map"]["sec_booking"])
    assert created["category_ids"] == [env.gb.categories[new_section]]
    assert validate("goodbarber-sync-plan", done) == []


async def test_rerun_of_executed_plan_creates_nothing(env: Env, tmp_path):
    plan = await _plan(env)
    await _executor(env).execute(plan, env.ctx("goodbarber_sync"), _noop)
    writes = len(env.gb.writes)
    sections, articles = len(env.gb.sections), len(env.gb.articles)
    # même journal local (double approbation) puis journal vierge (autre machine) : relecture avant écriture
    again = await _executor(env).execute(plan, env.ctx("goodbarber_sync"), _noop)
    fresh = project_sessions(tmp_path / "other.sqlite3")
    other = await _executor(env, fresh).execute(plan, env.ctx("goodbarber_sync"), _noop)
    assert len(env.gb.writes) == writes
    assert (len(env.gb.sections), len(env.gb.articles)) == (sections, articles)
    assert again["status"] == other["status"] == "verified"


async def test_ambiguous_remote_state_aborts_the_plan(env: Env):
    env.gb = InvisibleWrites(env.guard)
    plan = await _plan(env)
    done = await _executor(env).execute(plan, env.ctx("goodbarber_sync"), _noop)
    assert done["status"] == "aborted_ambiguous_state"
    ops = sorted(done["operations"], key=lambda o: o["order"])
    first_bad = next(o for o in ops if o["status"] == "failed")
    assert first_bad["result"]["error_code"] == "ambiguous_remote_state"
    after = [o for o in ops if o["order"] > first_bad["order"]]
    assert after and all(o["status"] == "skipped" for o in after)
    sent_sections = [w for w in env.gb.writes if w[0] == "content.add_section"]
    assert len(sent_sections) == 1 and not [w for w in env.gb.writes if w[0] == "content_add"]
    todo = [c["task"] for c in done["manual_checklist"]]
    assert any(t.startswith("À faire à la main") for t in todo)
    assert validate("goodbarber-sync-plan", done) == []


async def test_executor_refuses_a_capability_it_cannot_verify(env: Env):
    plan = await _plan(env)
    rogue = {
        **plan["operations"][0],
        "op_id": "op_01JH0000000000000000000099",
        "order": 99,
        "capability_ref": "cap_content_delete_section",
        "tool_name": "content.delete_section",
        "idempotency_key": f"{PROJECT_ID}:rogue",
    }
    plan["operations"].append(rogue)
    done = await _executor(env).execute(plan, env.ctx("goodbarber_sync"), _noop)
    bad = next(o for o in done["operations"] if o["op_id"] == rogue["op_id"])
    assert bad["status"] == "failed" and bad["result"]["error_code"] == "policy_denied"
    assert not [w for w in env.gb.writes if w[0] == "content.delete_section"]


async def test_category_lag_fails_only_its_articles_then_rerun_completes(env: Env):
    """Cas mesuré en réel (P09) : rubrique créée, catégorie encore invisible côté MCP après l'attente."""
    plan = await _plan(env)
    env.gb.category_lag = 10_000  # catégorie des rubriques neuves invisible pendant ce passage
    executor = _executor(env)
    executor.category_poll_attempts = 2
    done = await executor.execute(plan, env.ctx("goodbarber_sync"), _noop)
    assert done["status"] == "partially_synced"  # pas d'arrêt : rien n'a été écrit à l'aveugle
    article = next(o for o in done["operations"] if o["target_element"] == "sec_booking:1")
    assert article["status"] == "failed" and article["result"]["error_code"] == "not_found"
    assert "relancer" in article["result"]["error_message"]
    section = next(o for o in done["operations"] if o["target_element"] == "sec_booking")
    assert section["status"] == "verified"
    assert any("Comment réserver" in c["task"] for c in done["manual_checklist"])
    sections = len(env.gb.sections)

    env.gb.category_lag, env.gb._hidden = 0, {}  # la catégorie est enfin visible : relance du même plan
    again = await _executor(env).execute(plan, env.ctx("goodbarber_sync"), _noop)
    assert again["status"] == "verified"
    assert len(env.gb.sections) == sections  # aucune rubrique recréée
    assert [a["title"] for a in env.gb.articles].count("Comment réserver") == 1
