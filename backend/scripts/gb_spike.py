"""Spike GoodBarber (mission P01) : catalogue, lectures, écritures explicites, Capability Registry.

    uv run python scripts/gb_spike.py catalog          # catalogue des fonctions + spec OpenAPI (preuve brute)
    uv run python scripts/gb_spike.py read-tests       # lectures réelles : rubriques, app, design, journal
    uv run python scripts/gb_spike.py capabilities     # data/goodbarber/capabilities_v1.json (validé)
    uv run python scripts/gb_spike.py write-tests --allow-write  # écritures de test annulables
    uv run python scripts/gb_spike.py undo --step 123 --allow-write

Sorties dans data/goodbarber/ (ignoré par git). Aucune clé écrite : seulement les réponses de l'API.
Écritures : uniquement avec --allow-write, jamais de suppression ni de publication.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.contracts.schema_registry import validate  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.providers.goodbarber import GoodBarberBuilderClient, app_target, section_target  # noqa: E402

SETTINGS = get_settings()
OUT = SETTINGS.data_dir / "goodbarber"
TESTS = OUT / "tests"
REPO = Path(__file__).resolve().parents[2]
SNAPSHOT = REPO / "docs" / "goodbarber_catalog_snapshot.json"

# Fonctions retenues pour le registre : celles dont le blueprint a besoin (structure, design, identité).
# Liste établie à partir du catalogue réel (GET /functions) ; aucune n'est inventée : le script échoue si
# l'une d'elles n'y figure pas.
SELECTED = {
    "content.add_section": ("create", "section"),
    "content.set_section_icon": ("update", "section icon"),
    "content.set_section_status": ("publish", "section status"),
    "content.move_section": ("update", "section order"),
    "content.delete_section": ("delete", "section"),
    "content.delete_demo_content": ("delete", "demo content"),
    "colors.create_palette": ("create", "color palette"),
    "colors.apply_palette": ("update", "color palette"),
    "fonts.apply_palette": ("update", "font palette"),
    "general.update_design": ("update", "app header design"),
    "preview_icon.update_name": ("update", "app name"),
    "home.add_widget": ("create", "home widget"),
    "home.reorder_widgets": ("update", "home widgets order"),
    "navigation.change_mode": ("update", "navigation mode"),
    "design_buttons.update_design": ("update", "buttons design"),
}

# SectionType interne -> rubrique GoodBarber (valeurs de l'enum ContentAddSectionOptions.type de l'OpenAPI).
SECTION_MAP: dict[str, tuple[str, str | None, str]] = {
    "home": (
        "direct",
        "GBModuleTypeHome",
        "Rubrique d'accueil fournie par le template ; on y ajoute des widgets.",
    ),
    "about": ("direct", "GBModuleTypeAbout", "Page À propos."),
    "news": (
        "direct",
        "GBModuleTypeArticle",
        "Rubrique articles ; contenu via MCP content_add (OAuth) ou flux RSS.",
    ),
    "events": (
        "direct",
        "GBModuleTypeAgenda",
        "Rubrique agenda ; création des événements à confirmer (MCP).",
    ),
    "products": ("approximate", "GBModuleTypeArticle", "Pas de boutique sur une app Classic : articles."),
    "services": ("approximate", "GBModuleTypeArticle", "Une fiche article par service."),
    "menu": ("approximate", "GBModuleTypeArticle", "Carte / menu sous forme d'articles."),
    "rooms_accommodation": ("approximate", "GBModuleTypeArticle", "Une fiche article par chambre."),
    "gallery": ("direct", "GBModuleTypePhoto", "Galerie photo ; ajout des photos à confirmer (MCP)."),
    "videos": ("direct", "GBModuleTypeVideo", "Rubrique vidéo (source YouTube/Vimeo possible)."),
    "map_locations": (
        "direct",
        "GBModuleTypeMaps",
        "Carte ; lieux via MCP content_add type map (lat/lng requis).",
    ),
    "contact": ("direct", "GBModuleTypeContact", "Rubrique contact."),
    "opening_hours": ("approximate", "GBModuleTypeAbout", "Horaires dans une page de type About."),
    "team": ("approximate", "GBModuleTypeArticle", "Une fiche par membre."),
    "testimonials": ("approximate", "GBModuleTypeArticle", "Avis sous forme d'articles (citations)."),
    "faq": ("approximate", "GBModuleTypeArticle", "Une question par article."),
    "booking": (
        "manual_required",
        None,
        "Extension de réservation : installation et compte à faire à la main.",
    ),
    "external_link": ("direct", "GBModuleTypeClickto", "Lien vers une URL externe."),
    "social_links": (
        "approximate",
        "GBModuleTypeClickto",
        "Liens sociaux ; Instagram/Facebook/Twitter existent.",
    ),
    "open_data_discovery": ("approximate", "GBModuleTypeMaps", "Points d'intérêt open data sur une carte."),
    "form": ("direct", "GBModuleTypeForm", "Formulaire GoodBarber."),
    "custom_page": (
        "approximate",
        "GBModuleTypeCustom",
        "Code personnalisé (HTML/JS) : à réserver aux cas utiles.",
    ),
    "other": ("unknown", None, "À décider au cas par cas."),
}


def now() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def dump(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def options_schema_name(function_id: str) -> str:
    return "".join(p[:1].upper() + p[1:] for p in re.split(r"[._]", function_id)) + "Options"


async def cmd_catalog(gb: GoodBarberBuilderClient) -> None:
    functions = await gb.list_functions()
    spec_url = gb.cfg["builder_openapi_url"]
    async with httpx.AsyncClient(timeout=120) as c:
        r = await c.get(spec_url)
        r.raise_for_status()
        openapi = r.json()
    schemas = openapi.get("components", {}).get("schemas", {})
    with_schema = sum(1 for f in functions if options_schema_name(f["id"]) in schemas)
    dump(OUT / "builder_openapi.json", openapi)
    dump(OUT / "catalog_raw.json", {"observed_at": now(), "source": "GET /functions", "functions": functions})
    snapshot = {
        "observed_at": now(),
        "source": "GoodBarber Builder API (Classic) GET /functions ; schémas d'options : " + spec_url,
        "note": "Copie versionnée sans secret ni identifiant d'app (preuve du catalogue réel, spike P01).",
        "functions": [
            {
                k: f.get(k)
                for k in ("id", "title", "kind", "entity_kind", "section_type", "panel", "enabled", "options")
            }
            for f in functions
        ],
    }
    SNAPSHOT.write_text(json.dumps(snapshot, ensure_ascii=False, indent=1), encoding="utf-8")
    missing = [f for f in SELECTED if f not in {x["id"] for x in functions}]
    print(
        f"{len(functions)} fonctions ({sum(bool(f.get('enabled')) for f in functions)} activées) ; "
        f"{with_schema} avec schéma d'options dans l'OpenAPI ({len(r.content) // 1_000_000} Mo)."
    )
    print("Fonctions retenues absentes du catalogue :", missing or "aucune")


async def cmd_read_tests(gb: GoodBarberBuilderClient) -> None:
    async def record(name: str, request: str, coro) -> Any:
        try:
            data = await coro
            ok = True
        except AppError as exc:
            data, ok = exc.to_dict(), False
        dump(TESTS / f"read_{name}.json", {"at": now(), "request": request, "ok": ok, "response": data})
        print(f"  {'✔' if ok else '✘'} {request}")
        return data if ok else None

    sections = await record("sections", "GET /sections", gb.list_sections()) or []
    for s in sections:
        await record(
            f"section_{s['section_type']}", f"GET /sections/{{id}} ({s['name']})", gb.get_section(s["id"])
        )
    await record("app", "GET /app", gb.get_app())
    for fn in (
        "colors.apply_palette",
        "fonts.apply_palette",
        "preview_icon.update_name",
        "general.update_design",
    ):
        await record(f"values_{fn}", f"GET /app/functions/{fn}", gb.get_values(app_target(), fn))
    await record("journal", "GET /journal?limit=20", gb.journal(20))
    print(f"Réponses dans {TESTS}")


async def cmd_write_tests(gb: GoodBarberBuilderClient) -> None:
    tag = datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
    results: list[dict[str, Any]] = []

    async def write(name: str, target: str, fn: str, options: dict[str, Any]) -> dict[str, Any] | None:
        key = f"spike-p01-{tag}-{name}"
        try:
            resp = await gb.call_function(target, fn, options, idempotency_key=key)
            ok = True
        except AppError as exc:
            resp, ok = exc.to_dict(), False
        entry = {
            "at": now(),
            "function": fn,
            "target": target,
            "options": options,
            "ok": ok,
            "response": resp,
        }
        dump(TESTS / f"write_{name}.json", entry)
        results.append(entry)
        print(f"  {'✔' if ok else '✘'} {fn} -> journal_id={resp.get('journal_id') if ok else resp}")
        return resp if ok else None

    before = {s["id"] for s in await gb.list_sections()}
    title = f"[spike] Actualités {tag[-6:]}"
    await write(
        "add_section",
        app_target(),
        "content.add_section",
        {"type": "GBModuleTypeArticle", "title": title, "published": False},
    )
    after = await gb.list_sections()
    created = [s for s in after if s["id"] not in before]
    print("  relecture rubriques : nouvelle(s) =", [(s["id"], s["name"], s["state"]) for s in created])
    if created:
        detail = await gb.get_section(created[0]["id"])
        dump(TESTS / "write_add_section_readback.json", detail)
        print(f"  relecture {section_target(created[0]['id'])} : type={detail.get('section_type')}")

    palette = {
        "palette.name": f"[spike] palette {tag[-6:]}",
        "palette.apply": False,
        "header.background_color": "#0B3D5C",
        "header.title_color": "#FFFFFF",
        "main.color_1": "#E07A2D",
    }
    await write("create_palette", app_target(), "colors.create_palette", palette)
    app_state = await gb.get_app()
    names = [p.get("name") for p in app_state.get("custom_palettes", [])]
    print("  relecture palettes personnalisées :", names)
    dump(
        TESTS / "write_summary.json",
        {"tag": tag, "results": results, "created_sections": created, "custom_palettes": names},
    )
    print("Annulation possible : uv run python scripts/gb_spike.py undo --step <journal_id> --allow-write")


async def cmd_undo(gb: GoodBarberBuilderClient, step: int) -> None:
    resp = await gb.undo(step, idempotency_key=f"spike-p01-undo-{step}")
    dump(TESTS / f"undo_{step}.json", resp)
    print(json.dumps(resp, ensure_ascii=False)[:500])


def cmd_capabilities() -> None:
    catalog = json.loads((OUT / "catalog_raw.json").read_text(encoding="utf-8"))
    openapi = json.loads((OUT / "builder_openapi.json").read_text(encoding="utf-8"))
    schemas = openapi["components"]["schemas"]
    known = {f["id"]: f for f in catalog["functions"]}
    written = {}
    summary = TESTS / "write_summary.json"
    if summary.exists():
        for r in json.loads(summary.read_text(encoding="utf-8"))["results"]:
            written[r["function"]] = r
    caps = []
    for fn, (op, target) in SELECTED.items():
        if fn not in known:
            raise SystemExit(f"{fn} absente du catalogue réel : refus de l'inscrire au registre")
        tested = written.get(fn, {}).get("ok", False)
        caps.append(
            {
                "capability_id": "cap_" + fn.replace(".", "_"),
                "tool_name": fn,
                "source": "api",
                "description": known[fn].get("title") or fn,
                "input_schema": schemas.get(options_schema_name(fn), {"type": "object"}),
                "operation_type": op,
                "target_object": target,
                "side_effects": ["étape du journal GoodBarber (annulable sauf suppression définitive)"],
                "required_permissions": ["clé API module myapp, droit Read and write"],
                "idempotency_strategy": "read_before_write",
                "constraints": ["POST avec Idempotency-Key", "60 écritures/min/app (doc, rate_limited)"],
                "verification_status": "tested_live" if tested else "schema_inspected",
                "test_evidence_path": f"data/goodbarber/tests/write_{fn}.json" if tested else None,
                "last_tested_at": written[fn]["at"] if tested else None,
                "allowed_in_sync": tested and op not in ("delete", "publish"),
            }
        )
    by_gb = {c["tool_name"]: c["capability_id"] for c in caps}
    registry = {
        "schema_version": "2.0.0",
        "version": 1,
        "observed_at": now(),
        "environment": {
            "access_method": "mcp_and_api",
            "mcp_server": "https://mcp.goodbarber.dev/v2/{app_id}/mcp",
            "api_base_url": "https://classic.goodbarber.dev/myappapi/v1/apps/{app_id}",
            "app_ref": "GOODBARBER_APP_ID (.env)",
            "template_description": "App Classic de test créée à la main (template par défaut : "
            "Home, Videos, "
            "Podcasts, Blog, Calendar, About us, Contact us, Favorites, Settings, Search).",
            "raw_catalog_path": "data/goodbarber/catalog_raw.json",
            "documentation_refs": [
                "https://classic.goodbarber.dev/myappapi/latest/documentation/",
                "https://classic.goodbarber.dev/publicapi/latest/documentation/",
                "https://www.goodbarber.com/mcp-complete-guide/",
            ],
        },
        "capabilities": caps,
        "section_type_support": [
            {
                "section_type": st,
                "support": sup,
                "goodbarber_component_name": comp,
                "notes": note,
                "capability_refs": [by_gb["content.add_section"]] if comp and st != "home" else [],
            }
            for st, (sup, comp, note) in SECTION_MAP.items()
        ],
        "theme_support": [
            {
                "theme_role": "primary/secondary/accent colors",
                "support": "direct",
                "capability_refs": [by_gb["colors.create_palette"], by_gb["colors.apply_palette"]],
                "notes": "Palette : header, main.color_1..4, basic, fond, menu, boutons.",
            },
            {
                "theme_role": "typography",
                "support": "direct",
                "capability_refs": [by_gb["fonts.apply_palette"]],
                "notes": "Polices par niveau de titre ; liste des polices disponibles à lire dans l'OpenAPI.",
            },
            {
                "theme_role": "app name",
                "support": "direct",
                "capability_refs": [by_gb["preview_icon.update_name"]],
                "notes": None,
            },
            {
                "theme_role": "header style",
                "support": "direct",
                "capability_refs": [by_gb["general.update_design"]],
                "notes": "Logo ou titre, taille, couleurs du header.",
            },
            {
                "theme_role": "app icon / splash",
                "support": "unknown",
                "capability_refs": [],
                "notes": "Fonctions d'icône présentes au catalogue (app_icon) mais non testées.",
            },
        ],
        "manual_constraints": [
            {
                "task": "Créer l'app de départ (template) dans le back office",
                "reason": "Contrainte projet (ADR-010) et l'API ne crée pas d'app Classic pour nous.",
                "instructions": None,
                "estimated_minutes": 10,
            },
            {
                "task": "Créer une clé API module myapp « Read and write »",
                "reason": "Clé montrée une seule fois.",
                "instructions": "Back office > API, puis GOODBARBER_API_KEY / GOODBARBER_APP_ID dans .env",
                "estimated_minutes": 2,
            },
            {
                "task": "Autoriser le serveur MCP une fois (OAuth)",
                "reason": "Le MCP refuse la clé brute : OAuth 2.1 "
                "avec page d'autorisation où l'on colle la clé.",
                "instructions": None,
                "estimated_minutes": 2,
            },
            {
                "task": "Publier l'app / relancer les builds",
                "reason": "Publication jamais automatique (CLAUDE.md).",
                "instructions": None,
                "estimated_minutes": 5,
            },
        ],
    }
    errors = validate("goodbarber-capabilities", registry)
    dump(OUT / "capabilities_v1.json", registry)
    print(
        f"{len(caps)} capacités, {sum(c['allowed_in_sync'] for c in caps)} autorisées en sync ; "
        f"validation : {'OK' if not errors else errors[:5]}"
    )


async def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("command", choices=["catalog", "read-tests", "capabilities", "write-tests", "undo"])
    parser.add_argument("--allow-write", action="store_true")
    parser.add_argument("--step", type=int)
    args = parser.parse_args()
    if args.command == "capabilities":
        cmd_capabilities()
        return
    if args.command in ("write-tests", "undo") and not args.allow_write:
        raise SystemExit("Écriture refusée : relancer avec --allow-write (app de test uniquement).")
    gb = GoodBarberBuilderClient()
    try:
        if args.command == "catalog":
            await cmd_catalog(gb)
        elif args.command == "read-tests":
            await cmd_read_tests(gb)
        elif args.command == "write-tests":
            await cmd_write_tests(gb)
        elif args.command == "undo":
            if args.step is None:
                raise SystemExit("--step obligatoire")
            await cmd_undo(gb, args.step)
    finally:
        await gb.aclose()


if __name__ == "__main__":
    asyncio.run(main())
