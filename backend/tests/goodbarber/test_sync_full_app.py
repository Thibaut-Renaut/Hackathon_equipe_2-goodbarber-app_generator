# ruff: noqa: E501
"""ADR-075 — app complète : polices, navigation, articles illustrés, agenda, carte, galerie, page À propos,
contact, lien ; exécution vérifiée puis relance sans aucune écriture (GoodBarber simulé)."""

from __future__ import annotations

import copy
from typing import Any

from app.contracts.schema_registry import validate
from app.services.sync_executor import SyncExecutor
from app.services.sync_planner import SECTION_MARKER, SyncPlanner, flatten_values
from app.services.sync_planner import VALUES_FUNCTION as VALUES
from tests.goodbarber.conftest import PROJECT_ID, Env, blueprint, contents

OWN = "https://www.example.com/img/"


def _asset(asset_id: str, name: str, reuse: str = "owned_by_entity_presumed") -> dict[str, Any]:
    return {
        "asset_id": asset_id,
        "source_url": OWN + name,
        "reuse_status": reuse,
        "detected_metadata": {"is_vector": name.endswith(".svg")},
        "detection_context": {"alt": f"Photo {name}"},
    }


ASSETS = {
    a["asset_id"]: a
    for a in (
        _asset("asset_a", "cave.jpg"),
        _asset("asset_b", "terrasse.jpg"),
        _asset("asset_logo", "logo.svg"),
        _asset("asset_stock", "stock.jpg", reuse="restricted"),
    )
}


def _content(cid: str, title: str, **extra: Any) -> dict[str, Any]:
    base = copy.deepcopy(next(iter(contents().values())))
    base.update({"content_id": cid, "title": title, "asset_refs": [], "contact_points": [], "links": []})
    base.update(extra)
    return base


def _section(sid: str, st: str, title: str, refs: list[str], **extra: Any) -> dict[str, Any]:
    return {
        "section_id": sid,
        "section_type": st,
        "title": title,
        "purpose": title,
        "data_source": {"kind": "content_items" if refs else "none"},
        "content_refs": refs,
        "priority": 2,
        "rationale": "test",
        "fallback_section_types": [],
        **extra,
    }


def _inputs() -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    items = {
        c["content_id"]: c
        for c in (
            _content("cnt_news", "Nouvelle cave", asset_refs=["asset_a", "asset_stock", "asset_logo"]),
            _content("cnt_event", "Dégustation", event={"start": "2027-03-12T18:00:00+01:00", "end": None}),
            _content("cnt_event_nodate", "Atelier sans date", event=None),
            _content(
                "cnt_shop",
                "Boutique",
                place={"address": {"formatted": "1 cours Paoli, Corte"}, "geo": {"lat": 42.3, "lon": 9.15}},
            ),
            _content("cnt_nogeo", "Entrepôt", place={"address": {"city": "Corte"}, "geo": None}),
            _content("cnt_about", "Notre histoire", body="Fondée en **1887**."),
            _content(
                "cnt_contact",
                "Nous joindre",
                contact_points=[{"kind": "phone", "value": "+33 4 95 00 00 00", "label": "Téléphone"}],
            ),
        )
    }
    bp = blueprint()
    bp["theme"]["fonts"] = {"heading": "Playfair Display", "body": "Lato"}
    bp["navigation"]["pattern"] = "tab_bar"
    bp["sections"] = [
        bp["sections"][0],
        _section("sec_news", "news", "Actualités", ["cnt_news"], asset_refs=["asset_b"]),
        _section("sec_events", "events", "Agenda", ["cnt_event", "cnt_event_nodate"]),
        _section("sec_map", "map_locations", "Nous trouver", ["cnt_shop", "cnt_nogeo"]),
        _section("sec_gallery", "gallery", "Galerie", [], asset_refs=["asset_a", "asset_b", "asset_stock"]),
        _section("sec_about", "about", "À propos", ["cnt_about"], asset_refs=["asset_b"]),
        _section("sec_contact", "contact", "Contact", ["cnt_contact"]),
        _section(
            "sec_shop",
            "external_link",
            "Boutique en ligne",
            [],
            data_source={"kind": "external_url", "url": "https://shop.example.com"},
        ),
    ]
    return bp, items


async def _approved_plan(env: Env) -> dict[str, Any]:
    ctx = env.ctx("sync_planner")
    bp, items = _inputs()
    planner = SyncPlanner(env.registry)
    plan = planner.plan(
        project_id=PROJECT_ID,
        version=1,
        blueprint=bp,
        blueprint_ref="app_blueprint:v1",
        registry_ref="goodbarber_capabilities:v3",
        contents=items,
        remote_sections=await env.gb.list_sections(ctx),
        snapshot_path=None,
        remote_values={f: flatten_values(await env.gb.get_values(f, ctx)) for f in VALUES.values()},
        assets=ASSETS,
    )
    assert plan["status"] == "awaiting_approval", [
        o["result"] for o in plan["operations"] if not o["arguments_valid"]
    ]
    assert validate("goodbarber-sync-plan", plan) == []
    return {
        **plan,
        "status": "approved",
        "approval": {"validation_decision_ref": "val_01JH0000000000000000000000"},
        "operations": [{**o, "status": "approved"} for o in plan["operations"]],
    }


def _ops(plan: dict[str, Any]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for op in plan["operations"]:  # premier op par élément : la création, avant ses réglages de design
        out.setdefault(op["target_element"], op)
    return out


async def test_rules_map_every_tested_capability(env: Env):
    plan = await _approved_plan(env)
    ops = _ops(plan)
    assert ops["theme.fonts"]["arguments"]["main_title.font"] == "Playfair Display:700"
    assert ops["theme.fonts"]["arguments"]["normal_text.font"] == "Lato:400"
    assert ops["navigation.pattern"]["arguments"] == {"mode": "GBRootControllerTypeTabBar"}
    # Article illustré : image propre en miniature ; image « restricted » et SVG jamais publiés
    blocks = ops["sec_news:cnt_news"]["arguments"]["blocks"]
    images = [b["image"] for b in blocks if b["kind"] == "photo"]
    assert images == [OWN + "cave.jpg"] and blocks[0]["is_thumbnail"] is True
    event = ops["sec_events:cnt_event"]["arguments"]
    assert event["type"] == "event" and event["all_day"] is True  # pas de fin : journée entière
    assert "sec_events:cnt_event_nodate" not in ops  # pas de date : jamais inventée
    place = ops["sec_map:cnt_shop"]["arguments"]
    assert (place["latitude"], place["longitude"], place["address"]) == (42.3, 9.15, "1 cours Paoli, Corte")
    assert "sec_map:cnt_nogeo" not in ops  # pas de coordonnées prouvées : tâche manuelle
    gallery = ops["sec_gallery:gallery"]["arguments"]
    assert gallery["section_id"] == {SECTION_MARKER: ops["sec_gallery"]["op_id"]}
    assert [p["image"] for p in gallery["photos"]] == [OWN + "cave.jpg", OWN + "terrasse.jpg"]
    page = ops["sec_about:page"]["arguments"]
    assert page["type"] == "page" and "<strong>1887</strong>" in page["blocks"][-1]["text"]
    assert ops["sec_contact"]["arguments"]["type"] == "GBModuleTypeAbout"  # contact rendu éditable
    assert "+33 4 95 00 00 00" in ops["sec_contact:page"]["arguments"]["blocks"][-1]["text"]
    assert ops["sec_shop"]["arguments"]["link.target"] == {
        "type": "GBLinkTypeURL",
        "url": "https://shop.example.com",
    }
    tasks = " | ".join(c["task"] for c in plan["manual_checklist"])
    assert "Atelier sans date" in tasks and "Entrepôt" in tasks and "Polices" not in tasks


async def test_full_app_is_written_verified_then_rerun_writes_nothing(env: Env):
    plan = await _approved_plan(env)
    executor = SyncExecutor(gateway=env.gb, sessions=env.sessions, paths=env.paths, project_id=PROJECT_ID)
    executor.category_poll_delay_s = 0

    async def noop(_event: dict[str, Any]) -> None:
        return None

    done = await executor.execute(plan, env.ctx("goodbarber_sync"), noop)
    assert done["status"] == "verified", [
        (o["target_element"], o["result"]["error_message"])
        for o in done["operations"]
        if o["status"] != "verified"
    ]
    assert env.gb.values["fonts.apply_palette"]["normal_text.font"] == "Lato"  # relu sans « :400 »
    assert env.gb.values["navigation.change_mode"]["mode"] == "GBRootControllerTypeTabBar"
    gallery_id = int(done["remote_id_map"]["sec_gallery"])
    assert [p["title"] for p in env.gb.photos[gallery_id]] == ["Photo cave.jpg", "Photo terrasse.jpg"]
    about_id = int(done["remote_id_map"]["sec_about"])
    assert any("1887" in b["content"] for b in env.gb.pages[about_id])
    assert {a["type"] for a in env.gb.articles if a["id"] >= 70000} >= {"article", "event", "map"}

    writes = len(env.gb.writes)
    fresh = SyncExecutor(gateway=env.gb, sessions=env.sessions, paths=env.paths, project_id=PROJECT_ID)
    again = await fresh.execute(plan, env.ctx("goodbarber_sync"), noop)
    assert again["status"] == "verified" and len(env.gb.writes) == writes  # reprise : rien de réécrit


async def test_design_block_is_applied_to_app_sections_and_home_carousel(env: Env):
    """ADR-077 : transitions, formes, header, fiches visuelles, épingles, carrousel d'accueil."""
    bp, items = _inputs()
    bp["design"] = {
        "page_transition": "cover", "appear_animation": True, "haptic_feedback": False, "density": "spacious",
        "button_shape": "round", "thumbnail_shape": "rounded", "image_hover": "fade", "header_size": "big",
        "header_on_scroll": "shrink", "title_alignment": "center", "map_pin_style": 2,
        "home_hero": {"style": "carousel", "autoplay_seconds": 4, "fullscreen": True, "image_effect": "gradient"},
        "rationale": "test",
    }  # fmt: skip
    for s in bp["sections"]:
        s["detail_style"] = "visual"
    bp["home"]["highlight_section_refs"] = ["sec_news"]
    ctx = env.ctx("sync_planner")
    plan = SyncPlanner(env.registry).plan(
        project_id=PROJECT_ID, version=1, blueprint=bp, blueprint_ref="app_blueprint:v1",
        registry_ref="goodbarber_capabilities:v4", contents=items,
        remote_sections=await env.gb.list_sections(ctx), snapshot_path=None,
        remote_values={f: flatten_values(await env.gb.get_values(f, ctx)) for f in VALUES.values()},
        assets=ASSETS,
    )  # fmt: skip
    assert plan["status"] == "awaiting_approval"
    by_tool = {o["tool_name"]: o for o in plan["operations"]}
    assert by_tool["design_haptics.update_design"]["arguments"]["list_opening_effect"] == "cover"
    assert by_tool["design_thumbnails.update_design"]["arguments"]["pictures.hover_effect"] == "opacity"
    assert by_tool["maps.list.update_design"]["arguments"]["pin.style"].endswith("map-pin2.png")
    assert {
        "article.page.change_template",
        "agenda.page.change_template",
        "maps.page.change_template",
    } <= set(by_tool)
    plan = {
        **plan,
        "status": "approved",
        "approval": {"validation_decision_ref": "val_01JH0000000000000000000000"},
        "operations": [{**o, "status": "approved"} for o in plan["operations"]],
    }
    executor = SyncExecutor(gateway=env.gb, sessions=env.sessions, paths=env.paths, project_id=PROJECT_ID)
    executor.category_poll_delay_s = 0

    async def noop(_event: dict[str, Any]) -> None:
        return None

    done = await executor.execute(plan, env.ctx("goodbarber_sync"), noop)
    bad = [
        (o["tool_name"], o["result"]["error_message"])
        for o in done["operations"]
        if o["status"] != "verified"
    ]
    assert done["status"] == "verified", bad
    assert env.gb.values["design_haptics.update_design"]["list_opening_effect"] == "cover"
    assert env.gb.values["general.update_design"]["header.scroll_effect"] == "resizing"
    news = int(done["remote_id_map"]["sec_news"])
    assert env.gb.section_values[(news, "article.page.change_template")]["template"].endswith("ToolBarUp")
    block = env.gb.home_blocks[news]  # bloc d'accueil de la rubrique, pas la rubrique elle-même
    carousel = env.gb.section_values[
        (block, "widget_article.widget.immersive_story_slide_condensed.update_design")
    ]
    assert carousel == {
        "fullscreen.enabled": True,
        "image_effect.type": "gradient",
        "auto_scroll.duration": "4",
    }
    writes = len(env.gb.writes)
    fresh = SyncExecutor(gateway=env.gb, sessions=env.sessions, paths=env.paths, project_id=PROJECT_ID)
    again = await fresh.execute(plan, env.ctx("goodbarber_sync"), noop)
    assert again["status"] == "verified" and len(env.gb.writes) == writes
