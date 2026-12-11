"""Remise à zéro de l'app GoodBarber DE TEST (ADR-074). Outil à part : jamais appelé par le pipeline.

    uv run python scripts/gb_reset.py plan                      # lecture seule : ce qui serait supprimé
    uv run python scripts/gb_reset.py apply --app-id <id> --token <jeton du plan> --allow-delete

`apply` refuse si l'app ciblée n'est pas celle de GOODBARBER_APP_ID, ou si l'état a changé depuis `plan`
(le jeton est l'empreinte de la liste à supprimer). Conservés : Home, Favorites, Settings, Search (pages
système). Supprimés : toutes les autres rubriques (avec leurs contenus), le contenu de démo, les blocs
d'accueil sans rubrique (lien, réseaux sociaux). Nom et titre remis à RESET_NAME. Tout est relu ensuite.
Trace : data/goodbarber/tests/reset_<horodatage>.json (aucun secret).
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.providers.goodbarber import GoodBarberBuilderClient, app_target  # noqa: E402
from app.providers.goodbarber.mcp import GoodBarberMcpAuth, GoodBarberMcpClient  # noqa: E402

SETTINGS = get_settings()
TESTS = SETTINGS.data_dir / "goodbarber" / "tests"
KEEP_TYPES = {"GBModuleTypeHome", "GBModuleTypeBookmark", "GBModuleTypeSettings", "GBModuleTypeSearch"}
RESET_NAME = "testhackaton"


def _json(result: dict[str, Any]) -> Any:
    for part in result.get("content", []):
        if part.get("type") == "text":
            text = part["text"]
            start = text.find("{")  # le MCP peut faire précéder le JSON d'une phrase (« Next step: … »)
            try:
                return json.loads(text[start:] if start >= 0 else text)
            except ValueError:
                return {}
    return result.get("structuredContent") or result


async def inventory(gb: GoodBarberBuilderClient, mcp: GoodBarberMcpClient) -> dict[str, Any]:
    sections = await gb.list_sections()
    app = _json(await mcp.call_tool("myapp_get_app", {}))
    delete = [
        {"id": s["id"], "type": s.get("section_type"), "name": s.get("name")}
        for s in sections
        if s.get("section_type") not in KEEP_TYPES
    ]
    deleted_pages = {str(s["id"]) for s in delete}
    blocks = [
        {"id": b["id"], "name": b.get("name"), "type": b.get("type")}
        for b in app.get("home_blocks", [])
        if not b.get("page") or str(b.get("page")) in deleted_pages
    ]
    orphan_blocks = [
        b for b in blocks if b["type"] != "content"
    ]  # les blocs de contenu partent avec la rubrique
    keep = [s.get("name") for s in sections if s.get("section_type") in KEEP_TYPES]
    token = hashlib.sha1(json.dumps([delete, orphan_blocks], sort_keys=True).encode()).hexdigest()[:12]
    return {
        "app_id": str(gb.app_id),
        "app_name": app.get("app", {}).get("name"),
        "keep": keep,
        "delete_sections": delete,
        "remove_home_blocks": orphan_blocks,
        "token": token,
    }


async def apply(gb: GoodBarberBuilderClient, mcp: GoodBarberMcpClient, inv: dict[str, Any]) -> dict[str, Any]:
    tag = datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
    steps: list[dict[str, Any]] = []

    async def builder(name: str, fn: str, options: dict[str, Any]) -> None:
        try:
            resp = await gb.call_function(app_target(), fn, options, idempotency_key=f"reset-{tag}-{name}")
            steps.append({"step": name, "ok": True, "journal_id": resp.get("journal_id")})
        except AppError as exc:
            steps.append({"step": name, "ok": False, "error": exc.to_dict()})
        print(f"  {'✔' if steps[-1]['ok'] else '✘'} {name}")

    for block in inv["remove_home_blocks"]:
        try:
            await mcp.call_tool("myapp_remove", {"target": {"scope": "home_block", "item": str(block["id"])}})
            steps.append({"step": f"home_block {block['id']}", "ok": True})
        except AppError as exc:
            steps.append({"step": f"home_block {block['id']}", "ok": False, "error": exc.to_dict()})
        print(f"  {'✔' if steps[-1]['ok'] else '✘'} bloc d'accueil « {block['name']} »")
    for section in inv["delete_sections"]:
        await builder(
            f"section-{section['id']}",
            "content.delete_section",
            {"section_id": int(section["id"]), "with_children": True},
        )
    await builder("demo-content", "content.delete_demo_content", {})
    await builder("name", "preview_icon.update_name", {"app.name": RESET_NAME})
    await builder("title", "general.update_design", {"title.text": RESET_NAME})

    after = await inventory(gb, mcp)
    report = {"at": tag, "before": inv, "steps": steps, "after": after}
    TESTS.mkdir(parents=True, exist_ok=True)
    (TESTS / f"reset_{tag}.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), "utf-8")
    return report


async def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("command", choices=["plan", "apply"])
    parser.add_argument("--app-id")
    parser.add_argument("--token")
    parser.add_argument("--allow-delete", action="store_true")
    args = parser.parse_args()
    gb = GoodBarberBuilderClient()
    auth = GoodBarberMcpAuth()
    mcp = GoodBarberMcpClient(auth)
    try:
        await mcp.initialize()
        inv = await inventory(gb, mcp)
        if args.command == "plan":
            print(json.dumps(inv, ensure_ascii=False, indent=1))
            return
        if not args.allow_delete:
            raise SystemExit("Suppression refusée : --allow-delete obligatoire.")
        if args.app_id != inv["app_id"]:
            raise SystemExit(f"App refusée : --app-id doit valoir l'app de test ({inv['app_id']}).")
        if args.token != inv["token"]:
            raise SystemExit("L'état de l'app a changé depuis le plan : relancer `plan` et vérifier.")
        report = await apply(gb, mcp, inv)
        print(json.dumps(report["after"], ensure_ascii=False, indent=1))
    finally:
        await gb.aclose()
        await auth.client.aclose()


if __name__ == "__main__":
    asyncio.run(main())
