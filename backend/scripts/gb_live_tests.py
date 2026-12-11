"""Tests réels des capacités GoodBarber nécessaires à une app complète (ADR-075), sur l'app DE TEST.

    uv run python scripts/gb_live_tests.py --allow-write

Chaque étape : requête, réponse, relecture, verdict → data/goodbarber/tests/live_<horodatage>.json.
Rien n'est supprimé ni publié en dehors de l'app de test (les contenus y sont publiés : ADR-044).
Les sorties servent de preuves au registre v3 (scripts/gb_spike.py capabilities).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.providers.goodbarber import GoodBarberBuilderClient, app_target  # noqa: E402
from app.providers.goodbarber.gateway import mcp_payload  # noqa: E402
from app.providers.goodbarber.mcp import GoodBarberMcpAuth, GoodBarberMcpClient  # noqa: E402

TESTS = get_settings().data_dir / "goodbarber" / "tests"
IMAGE = "https://media.cdnws.com/_i/425397/RAW-101/660/2/crea-casanova-cave.jpeg"
IMAGE_2 = "https://media.cdnws.com/_i/425397/80/3312/80/pesto.jpeg"
SECTION_KIND = {
    "GBModuleTypeArticle": "article",
    "GBModuleTypeAgenda": "event",
    "GBModuleTypeMaps": "map",
    "GBModuleTypePhoto": "photo",
    "GBModuleTypeVideo": "video",
}


def same_font(value: str) -> str:
    """GoodBarber relit le poids 400 sans suffixe (« Nunito Sans:400 » → « Nunito Sans »)."""
    return value[: -len(":400")] if value.endswith(":400") else value


class Live:
    def __init__(self) -> None:
        self.tag = datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
        self.gb = GoodBarberBuilderClient()
        self.auth = GoodBarberMcpAuth()
        self.mcp = GoodBarberMcpClient(self.auth)
        self.steps: list[dict[str, Any]] = []

    def record(self, name: str, ok: bool, **data: Any) -> None:
        self.steps.append({"step": name, "ok": ok, **data})
        print(f"  {'✔' if ok else '✘'} {name} {json.dumps(data, ensure_ascii=False)[:220]}")

    async def fn(self, name: str, function_id: str, options: dict[str, Any]) -> dict[str, Any] | None:
        try:
            resp = await self.gb.call_function(
                app_target(), function_id, options, idempotency_key=f"live-{self.tag}-{name}"
            )
            return resp
        except AppError as exc:
            self.record(name, False, function=function_id, options=options, error=exc.to_dict())
            return None

    async def tool(self, tool: str, args: dict[str, Any]) -> dict[str, Any]:
        return mcp_payload(await self.mcp.call_tool(tool, args))

    async def add_section(self, kind: str, title: str, **extra: Any) -> int | None:
        before = {s["id"] for s in await self.gb.list_sections()}
        options = {"type": kind, "title": title, "published": True, **extra}
        resp = await self.fn(f"section-{kind}-{abs(hash(title)) % 10**8}", "content.add_section", options)
        if resp is None:
            return None
        created = [s for s in await self.gb.list_sections() if s["id"] not in before]
        section_id = created[0]["id"] if created else None
        detail = await self.gb.get_section(section_id) if section_id else None
        self.record(
            f"add_section {kind}",
            section_id is not None,
            options=options,
            journal_id=resp.get("journal_id"),
            section_id=section_id,
            readback=detail,
        )
        return section_id

    async def category(self, section_id: int, section_type: str) -> tuple[int | None, float]:
        t0 = time.monotonic()
        for _ in range(15):
            data = await self.tool("content_get", {"type": "section", "section_type": section_type})
            for s in data.get("sections") or []:
                if str(s.get("id")) == str(section_id) and s.get("categories"):
                    return int(s["categories"][0]["id"]), round(time.monotonic() - t0, 1)
            await asyncio.sleep(2)
        return None, round(time.monotonic() - t0, 1)

    async def content_add(self, name: str, args: dict[str, Any], read_type: str) -> int | None:
        try:
            created = await self.tool("content_add", args)
        except AppError as exc:
            self.record(name, False, arguments=args, error=exc.to_dict())
            return None
        item = created.get("item") or created
        content_id = item.get("id")
        readback = (
            await self.tool("content_get", {"type": read_type, "content_id": content_id, "with_blocks": True})
            if content_id
            else None
        )
        self.record(name, bool(content_id), arguments=args, result=created, readback=readback)
        return content_id

    async def run(self) -> None:
        await self.mcp.initialize()
        # 1. Rubrique articles + délai de la catégorie + catégorie supplémentaire + article avec images
        art = await self.add_section("GBModuleTypeArticle", "Épicerie fine")
        if art:
            cat, waited = await self.category(art, "article")
            self.record("category visible (article)", cat is not None, category_id=cat, waited_s=waited)
            try:
                resp = await self.tool(
                    "myapp_add", {"add": {"kind": "category", "in": str(art), "name": "Coffrets"}}
                )
                data = await self.tool("content_get", {"type": "section", "section_type": "article"})
                sec = next((s for s in data.get("sections", []) if str(s.get("id")) == str(art)), {})
                self.record(
                    "myapp_add category",
                    any(c.get("title") == "Coffrets" for c in sec.get("categories", [])),
                    result=resp,
                    readback=sec,
                )
            except AppError as exc:
                self.record("myapp_add category", False, error=exc.to_dict())
            if cat:
                await self.content_add(
                    "content_add article + photos",
                    {
                        "type": "article",
                        "title": "La cave Casanova",
                        "category_ids": [cat],
                        "status": "published",
                        "summary": "Test réel : article avec image de couverture.",
                        "blocks": [
                            {"kind": "photo", "image": IMAGE, "is_thumbnail": True, "alt_text": "La cave"},
                            {"kind": "text", "text": "<p>Texte de test.</p>"},
                            {"kind": "photo", "image": IMAGE_2, "caption": "Pesto"},
                        ],
                    },
                    "article",
                )
        # 2. Agenda + événement
        agenda = await self.add_section("GBModuleTypeAgenda", "Agenda")
        if agenda:
            cat, waited = await self.category(agenda, "event")
            self.record("category visible (event)", cat is not None, category_id=cat, waited_s=waited)
            if cat:
                await self.content_add(
                    "content_add event",
                    {
                        "type": "event",
                        "title": "Dégustation de test",
                        "category_ids": [cat],
                        "status": "published",
                        "starts_at": "2027-03-12T18:00:00+01:00",
                        "ends_at": "2027-03-12T20:00:00+01:00",
                        "address": "Corte",
                        "blocks": [{"kind": "photo", "image": IMAGE, "is_thumbnail": True}],
                    },
                    "event",
                )
        # 3. Carte + lieu
        maps = await self.add_section("GBModuleTypeMaps", "Nous trouver")
        if maps:
            cat, waited = await self.category(maps, "map")
            self.record("category visible (map)", cat is not None, category_id=cat, waited_s=waited)
            if cat:
                await self.content_add(
                    "content_add map",
                    {
                        "type": "map",
                        "title": "Boutique (test)",
                        "category_ids": [cat],
                        "status": "published",
                        "address": "Corte, Haute-Corse",
                        "latitude": 42.3065,
                        "longitude": 9.1497,
                    },
                    "map",
                )
        # 4. Page À propos : blocs du corps de page
        about = await self.add_section("GBModuleTypeAbout", "À propos")
        if about:
            try:
                before = await self.tool(
                    "content_get", {"type": "page", "content_id": about, "with_blocks": True}
                )
                added = await self.tool(
                    "content_add",
                    {
                        "type": "page",
                        "content_id": about,
                        "blocks": [
                            {"kind": "photo", "image": IMAGE},
                            {"kind": "text", "text": "<h2>Notre histoire</h2><p>Texte de test.</p>"},
                        ],
                    },
                )
                after = await self.tool(
                    "content_get", {"type": "page", "content_id": about, "with_blocks": True}
                )
                self.record("content_add page (about)", True, before=before, result=added, readback=after)
            except AppError as exc:
                self.record("content_add page (about)", False, error=exc.to_dict())
        # 5. Contact : réglages lisibles de la page
        contact = await self.add_section("GBModuleTypeContact", "Contact")
        if contact:
            data = await self.tool("myapp_get_app", {"target": {"scope": "page", "page": str(contact)}})
            self.record("read contact page", True, readback=data)
            data = await self.tool(
                "myapp_get_app", {"target": {"scope": "page", "page": str(contact), "part": "settings"}}
            )
            self.record("read contact settings", True, readback=data)
        # 6. Lien externe
        link = await self.add_section(
            "GBModuleTypeClickto", "Boutique en ligne", **{"link.target": "https://www.casanova1887.com"}
        )
        self.record("clickto link.target", link is not None, section_id=link)
        # 7. Polices
        fonts = {"main_title.font": "Nunito Sans:700", "heading_1.font": "Nunito Sans:700",
                 "normal_text.font": "Nunito Sans:400"}  # fmt: skip
        resp = await self.fn("fonts", "fonts.apply_palette", fonts)
        if resp is not None:
            values = (await self.gb.get_values(app_target(), "fonts.apply_palette"))["values"]
            got = {k: values.get(k, {}).get("value") for k in fonts}
            self.record(
                "fonts.apply_palette",
                got == {k: same_font(v) for k, v in fonts.items()},
                options=fonts,
                readback=got,
            )
        # 8. Navigation
        resp = await self.fn("nav", "navigation.change_mode", {"mode": "GBRootControllerTypeTabBar"})
        if resp is not None:
            mode = (await self.gb.get_values(app_target(), "navigation.change_mode"))["values"]["mode"][
                "value"
            ]
            self.record("navigation.change_mode", mode == "GBRootControllerTypeTabBar", readback=mode)
        # 9. Icône + ordre de rubrique
        if art:
            icon = {"collection": "v2", "id": 100}
            resp = await self.fn("icon", "content.set_section_icon", {"section_id": art, "icon": icon})
            if resp is not None:
                self.record("set_section_icon", True, readback=await self.gb.get_section(art))
            resp = await self.fn("move", "content.move_section", {"section_id": art, "position": 1})
            if resp is not None:
                self.record("move_section", True, readback=await self.gb.list_sections())
        # 10. Accueil : bloc de contenu + bloc à propos
        for name, options in (
            ("home content", {"widget_type": "content", "source_section": art}),
            ("home agenda", {"widget_type": "content", "source_section": agenda}),
            ("home about", {"widget_type": "about"}),
            ("home social", {"widget_type": "social"}),
        ):
            if options.get("source_section", 1) is None:
                continue
            resp = await self.fn(name.replace(" ", "-"), "home.add_widget", options)
            if resp is not None:
                app = await self.tool("myapp_get_app", {})
                self.record(f"home.add_widget {name}", True, options=options, readback=app.get("home_blocks"))
        # 11. Aperçu final (lien non conservé : il contient un jeton)
        app = await self.tool("myapp_get_app", {})
        self.record(
            "final app", True, readback={k: app.get(k) for k in ("app", "pages", "menu", "home_blocks")}
        )

    async def close(self) -> None:
        TESTS.mkdir(parents=True, exist_ok=True)
        path = TESTS / f"live_{self.tag}.json"
        path.write_text(
            json.dumps({"tag": self.tag, "steps": self.steps}, ensure_ascii=False, indent=2), "utf-8"
        )
        print("Trace :", path)
        await self.gb.aclose()
        await self.auth.client.aclose()


async def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--allow-write", action="store_true")
    if not parser.parse_args().allow_write:
        raise SystemExit("Écriture refusée : relancer avec --allow-write (app de test uniquement).")
    live = Live()
    try:
        await live.run()
    finally:
        await live.close()


if __name__ == "__main__":
    asyncio.run(main())
