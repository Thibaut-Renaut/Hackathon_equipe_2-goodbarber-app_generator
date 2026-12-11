"""Spike GoodBarber (mission P01) : catalogue, lectures, écritures explicites, Capability Registry.

    uv run python scripts/gb_spike.py catalog          # catalogue des fonctions + spec OpenAPI (preuve brute)
    uv run python scripts/gb_spike.py read-tests       # lectures réelles : rubriques, app, design, journal
    uv run python scripts/gb_spike.py capabilities     # data/goodbarber/capabilities_v1.json (validé)
    uv run python scripts/gb_spike.py write-tests --allow-write  # écritures de test annulables
    uv run python scripts/gb_spike.py undo --step 123 --allow-write
    uv run python scripts/gb_spike.py mcp-login        # autorisation OAuth unique du MCP (navigateur)
    uv run python scripts/gb_spike.py mcp-catalog      # tools/list du MCP (preuve brute + copie versionnée)
    uv run python scripts/gb_spike.py mcp-read-tests   # lectures MCP : rubriques de contenu, aperçu
    uv run python scripts/gb_spike.py mcp-write-tests --allow-write   # article + événement en BROUILLON
    uv run python scripts/gb_spike.py p04-write-tests --allow-write   # rubrique masquée, palette, nom (P04)
    uv run python scripts/gb_spike.py p04-visible-tests --allow-write # rubrique visible + article publié
    (ADR-044)
    uv run python scripts/gb_spike.py p04-title-test --allow-write    # titre du header
    (general.update_design)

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
from app.providers.goodbarber.mcp import (  # noqa: E402
    GoodBarberMcpAuth,
    GoodBarberMcpClient,
    pkce_pair,
    redact_secrets,
)

SETTINGS = get_settings()
OUT = SETTINGS.data_dir / "goodbarber"
TESTS = OUT / "tests"
REPO = Path(__file__).resolve().parents[2]
SNAPSHOT = REPO / "docs" / "goodbarber_catalog_snapshot.json"
MCP_SNAPSHOT = REPO / "docs" / "goodbarber_mcp_catalog_snapshot.json"
CALLBACK_PORT = 8765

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
    # Macro-outils du pipeline (docs/GOODBARBER_TOOLS.md, ADR-076) : inscrits « schema_inspected »,
    # non autorisés en sync tant qu'un test réel n'a pas été fait sur l'app de test.
    "navigation.reorder_items": ("update", "menu order"),
    "design_thumbnails.update_design": ("update", "thumbnails style"),
    "design_spacing.update_design": ("update", "app spacing"),
    "design_background.update_design": ("update", "app background"),
    "design_floating_button.update_design": ("update", "floating button"),
    "design_floating_button.update_link": ("update", "floating button target"),
    "general.header_action.add": ("create", "header action"),
    "general.header_action.update": ("update", "header action"),
    "home.publish_widget": ("update", "home widget visibility"),
    "home.copy_widget": ("create", "home widget copy"),
    "widget_article.widget.change_template": ("update", "article widget template"),
    "article.list.change_template": ("update", "article list template"),
    "article.page.change_template": ("update", "article page template"),
    "article.list.copy_design_from": ("update", "article section design"),
    "article.content_settings.add_category": ("create", "article category"),
    "content.copy_section": ("create", "section copy"),
    "walkthrough.change_template": ("update", "walkthrough template"),
    "walkthrough.add_step": ("create", "walkthrough step"),
    "walkthrough.update_step": ("update", "walkthrough step"),
    # Design (ADR-077) : testés en réel par scripts/gb_design_tests.py (live_design_*.json).
    "design_haptics.update_design": ("update", "page transition, animations, haptics"),
    "maps.page.change_template": ("update", "map place page template"),
    "maps.list.update_design": ("update", "map pins"),
    "maps.list_2.change_template": ("update", "map list template"),
    "agenda.page.change_template": ("update", "event page template"),
    "agenda.list.change_template": ("update", "event list template"),
    "about.list.change_template": ("update", "about page template"),
    "photo.list.change_template": ("update", "gallery template"),
    "widget_article.widget.immersive_story_slide_condensed.update_design": ("update", "home carousel"),  # noqa: E501
}
# Fonctions de design prouvées par gb_design_tests.py (étape = id de fonction).
DESIGN_EVIDENCE = [
    "design_haptics.update_design", "design_spacing.update_design", "design_thumbnails.update_design",
    "design_buttons.update_design", "general.update_design", "article.list.change_template",
    "article.page.change_template", "maps.list_2.change_template", "maps.list.update_design",
    "maps.page.change_template", "photo.list.change_template", "agenda.list.change_template",
    "agenda.page.change_template", "about.list.change_template", "widget_article.widget.change_template",
    "widget_article.widget.immersive_story_slide_condensed.update_design",
]  # fmt: skip

# v2 (P04) : palette appliquée, nom, titre du header, rubrique visible + article publié testés en réel.
# v3 (ADR-075) : polices, navigation, icône, ordre, blocs d'accueil, liens, agenda/carte/galerie/à propos
# et contenus avec images testés en réel (scripts/gb_live_tests.py → data/goodbarber/tests/live_*.json).
# v4 (ADR-077) : design (transitions, animations, formes, header, gabarits, épingles, carrousel d'accueil).
# v5 (ADR-080) : myapp_change (logo par URL, header, accroche d'accueil, icônes d'onglets) testé en réel.
REGISTRY_VERSION = 5

# Étapes réussies de gb_live_tests.py → fonction Builder ou outil MCP prouvé.
LIVE_EVIDENCE = {
    "fonts.apply_palette": "fonts.apply_palette",
    "navigation.change_mode": "navigation.change_mode",
    "set_section_icon": "content.set_section_icon",
    "move_section": "content.move_section",
    "home.add_widget": "home.add_widget",
    "add_section": "content.add_section",
    "content_add": "content_add",
    "myapp_add category": "myapp_add",
    "myapp_add home_block": "myapp_add",
    "myapp_change": "myapp_change",
    **{fn: fn for fn in DESIGN_EVIDENCE},
}


def live_evidence() -> dict[str, tuple[str, str]]:
    """Fonction/outil -> (fichier de preuve, date) d'après les traces live_*.json (la plus récente gagne)."""
    found: dict[str, tuple[str, str]] = {}
    for f in sorted(TESTS.glob("live_*.json")):
        data = json.loads(f.read_text(encoding="utf-8"))
        at = datetime.strptime(data["tag"][:15], "%Y%m%dT%H%M%S").replace(tzinfo=UTC).isoformat()
        for step in data["steps"]:
            for prefix, fn in LIVE_EVIDENCE.items():
                if step["ok"] and step["step"].startswith(prefix):
                    found[fn] = (f"data/goodbarber/tests/{f.name}", at)
    return found


# Contraintes observées en réel (preuves dans data/goodbarber/tests/).
CONSTRAINTS: dict[str, list[str]] = {
    "content.add_section": [
        "published=false : rubrique masquée, absente de content_get MCP (même any_source) ⇒ aucune catégorie, "  # noqa: E501
        "contenu impossible (p04_write_tests.json)",
        "published=true : rubrique listée par content_get avec une « Catégorie principale » (p04_visible_tests.json)",  # noqa: E501
    ],
    "colors.create_palette": ["palette.apply=true : palette appliquée, header recoloré dans l'aperçu"],
    "preview_icon.update_name": ["nom sous l'icône et dans le back office ; PAS le titre du header"],
    "general.update_design": [
        "title.text (≤ 30 car.) : titre affiché dans le header (vérifié dans l'aperçu)"
    ],
    "fonts.apply_palette": [
        '"Famille:poids" relu tel quel, sauf le poids 400 relu sans suffixe ("Nunito Sans")',
    ],
    "home.add_widget": [
        "une rubrique de contenu créée par content.add_section reçoit déjà son bloc d'accueil : "
        "n'ajouter que des blocs sans rubrique (about, social…) sous peine de doublon",
    ],
    "content.set_section_icon": ["icône {collection, id} d'une collection du back office"],
}
CONSTRAINTS["content.add_section"] += [
    "catégorie d'une rubrique neuve visible dans content_get en moins d'une seconde (live_*.json)",
    "GBModuleTypeClickto : link.target est un objet ({type: GBLinkTypeURL, url} | GBLinkTypeActionCallUs "
    "+ phone | GBLinkTypeActionMail + email | GBLinkTypeSection + section_id) ; URL seule refusée (422)",
    "GBModuleTypeAbout : corps de page rempli par content_add type page, content_id = id de la rubrique",
    "GBModuleTypePhoto : pas de catégorie ; photos ajoutées par content_add type photo + section_id",
]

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


# Outils MCP retenus (noms copiés de tools/list) : (type d'opération, objet). Les autres outils du catalogue
# (réservations, membres, statistiques, studio de pages) ne servent pas à générer l'app.
MCP_SELECTED = {
    "content_get": ("read", "content item / content section"),
    "content_add": ("create", "article, event, map place, photo, video, page blocks"),
    "content_change": ("update", "content item"),
    "content_remove": ("delete", "content item"),
    "myapp_get_app": ("read", "app (pages, menu, design)"),
    "myapp_get_preview": ("read", "draft preview link (1 h)"),
    "myapp_change": ("update", "app design / page settings (draft)"),
    "myapp_add": ("create", "page, home block, menu item, category"),
    "myapp_remove": ("delete", "page, home block, menu item"),
    "myapp_undo": ("other", "change journal"),
    "push_send": ("publish", "push notification"),
}


def _proof_date(proof: Path) -> str:
    data = json.loads(proof.read_text(encoding="utf-8"))
    if "at" in data:
        return data["at"]
    return datetime.strptime(data["tag"][:15], "%Y%m%dT%H%M%S").replace(tzinfo=UTC).isoformat()


def mcp_capabilities() -> list[dict[str, Any]]:
    raw = OUT / "mcp_catalog_raw.json"
    if not raw.exists():
        return []
    tools = {t["name"]: t for t in json.loads(raw.read_text(encoding="utf-8"))["tools"]}
    evidence: dict[str, Path] = {}
    for f in sorted(TESTS.glob("mcp_*.json")):
        entry = json.loads(f.read_text(encoding="utf-8"))
        if entry.get("ok") and entry.get("tool"):
            evidence.setdefault(entry["tool"], f)
    for name, (path, _at) in live_evidence().items():
        if name in MCP_SELECTED and name not in evidence:
            evidence[name] = REPO / path
    caps = []
    for name, (op, target) in MCP_SELECTED.items():
        if name not in tools:
            raise SystemExit(f"{name} absent du catalogue MCP réel : refus de l'inscrire au registre")
        tool, proof = tools[name], evidence.get(name)
        tested = proof is not None
        caps.append(
            {
                "capability_id": f"cap_mcp_{name}",
                "tool_name": name,
                "source": "mcp",
                "description": (tool.get("description") or name).split(". ")[0][:300],
                "input_schema": tool.get("inputSchema", {"type": "object"}),
                "operation_type": op,
                "target_object": target,
                "side_effects": ["contenu publié visible immédiatement (status draft pour ne rien montrer)"]
                if name == "content_add"
                else [],
                "required_permissions": ["OAuth MCP, scopes myapp:read myapp:write"],
                "idempotency_strategy": "read_before_write" if op != "read" else "none_known",
                "constraints": (
                    ["pas de clé d'idempotence : jamais de nouvel essai automatique en écriture"]
                    + (
                        [
                            "réponse de forme variable (item/id) : vérifier par relecture de la catégorie",
                            "category_ids obligatoires : la rubrique doit être visible (published=true)",
                        ]
                        if name == "content_add"
                        else []
                    )
                )
                if op != "read"
                else [],
                "verification_status": "tested_live" if tested else "schema_inspected",
                "test_evidence_path": f"data/goodbarber/tests/{proof.name}" if tested else None,
                "last_tested_at": _proof_date(proof) if tested else None,
                "allowed_in_sync": tested and op not in ("delete", "publish"),
            }
        )
    return caps


def cmd_capabilities() -> None:
    catalog = json.loads((OUT / "catalog_raw.json").read_text(encoding="utf-8"))
    openapi = json.loads((OUT / "builder_openapi.json").read_text(encoding="utf-8"))
    schemas = openapi["components"]["schemas"]
    known = {f["id"]: f for f in catalog["functions"]}
    live = live_evidence()
    written: dict[str, dict[str, Any]] = {}
    evidence: dict[str, str] = {}
    summary = TESTS / "write_summary.json"
    if summary.exists():
        for r in json.loads(summary.read_text(encoding="utf-8"))["results"]:
            written[r["function"]] = r
    # Preuves unitaires (P01 puis P04) : la plus récente réussie l'emporte (write_p04_* après write_*).
    for f in sorted(TESTS.glob("write_*.json"), key=lambda p: (p.name.startswith("write_p04_"), p.name)):
        entry = json.loads(f.read_text(encoding="utf-8"))
        fn = entry.get("function")
        if fn and (entry.get("ok") or fn not in evidence):
            evidence[fn] = f"data/goodbarber/tests/{f.name}"
            if entry.get("ok"):
                written[fn] = entry
    caps = []
    for fn, (op, target) in SELECTED.items():
        if fn not in known:
            raise SystemExit(f"{fn} absente du catalogue réel : refus de l'inscrire au registre")
        tested = written.get(fn, {}).get("ok", False)
        if not tested and fn in live:
            evidence[fn], written[fn] = live[fn][0], {"ok": True, "at": live[fn][1]}
            tested = True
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
                "constraints": ["POST avec Idempotency-Key", "60 écritures/min/app (doc, rate_limited)"]
                + CONSTRAINTS.get(fn, []),
                "verification_status": "tested_live" if tested else "schema_inspected",
                "test_evidence_path": evidence.get(fn) if tested else None,
                "last_tested_at": written[fn]["at"] if tested else None,
                "allowed_in_sync": tested and op not in ("delete", "publish"),
            }
        )
    caps.extend(mcp_capabilities())
    by_gb = {c["tool_name"]: c["capability_id"] for c in caps}
    registry = {
        "schema_version": "2.0.0",
        "version": REGISTRY_VERSION,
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
    dump(OUT / f"capabilities_v{REGISTRY_VERSION}.json", registry)
    print(
        f"{len(caps)} capacités, {sum(c['allowed_in_sync'] for c in caps)} autorisées en sync ; "
        f"validation : {'OK' if not errors else errors[:5]}"
    )


async def cmd_mcp_login() -> None:
    """Ouvre la page d'autorisation GoodBarber ; l'humain y colle sa clé ; le code revient en local."""
    import secrets
    import threading
    import webbrowser
    from http.server import BaseHTTPRequestHandler, HTTPServer
    from urllib.parse import parse_qs, urlsplit

    auth = GoodBarberMcpAuth()
    redirect_uri = f"http://127.0.0.1:{CALLBACK_PORT}/callback"
    client_id = await auth.register(redirect_uri)
    verifier, challenge = pkce_pair()
    state = secrets.token_urlsafe(24)
    received: dict[str, str] = {}
    done = threading.Event()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802 (API de http.server)
            query = {k: v[0] for k, v in parse_qs(urlsplit(self.path).query).items()}
            if urlsplit(self.path).path != "/callback":
                self.send_response(404)
                self.end_headers()
                return
            received.update(query)
            ok = query.get("state") == state and "code" in query
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            msg = "GoodBarber connecté : vous pouvez fermer cet onglet." if ok else "Échec de l'autorisation."
            self.wfile.write(f"<p>{msg}</p>".encode())
            done.set()

        def log_message(self, *args):  # pas de journal de l'URL (elle contient le code)
            return

    server = HTTPServer(("127.0.0.1", CALLBACK_PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = await auth.authorization_url(client_id, redirect_uri, challenge, state)
    print(
        "Ouvrez cette page, collez la clé API GoodBarber (back office > Public API / MCP server) et validez :"
    )
    print(url)
    webbrowser.open(url)
    try:
        if not await asyncio.to_thread(done.wait, 600):
            raise SystemExit("Pas de retour d'autorisation en 10 minutes.")
    finally:
        server.shutdown()
    if received.get("state") != state or "code" not in received:
        raise SystemExit(f"Autorisation refusée : {received.get('error', 'état invalide')}")
    await auth.exchange(received["code"], verifier)
    print(f"MCP connecté. Jetons enregistrés dans {auth.store_path} (ignoré par git).")
    await auth.client.aclose()


async def cmd_mcp_catalog() -> None:
    auth = GoodBarberMcpAuth()
    mcp = GoodBarberMcpClient(auth)
    try:
        init = await mcp.initialize()
        tools = await mcp.list_tools()
    finally:
        await auth.client.aclose()
    dump(OUT / "mcp_catalog_raw.json", {"observed_at": now(), "initialize": init, "tools": tools})
    MCP_SNAPSHOT.write_text(
        json.dumps(
            {
                "observed_at": now(),
                "source": "MCP tools/list (endpoint par app, identifiant retiré)",
                "server": init.get("serverInfo"),
                "protocol": init.get("protocolVersion"),
                "tools": tools,
            },
            ensure_ascii=False,
            indent=1,
        ).replace(str(SETTINGS.goodbarber_app_id), "{app_id}"),
        encoding="utf-8",
    )
    print(f"Serveur {init.get('serverInfo')} protocole {init.get('protocolVersion')} : {len(tools)} outils")
    for tool in tools:
        first_line = (tool.get("description") or "").strip().splitlines()[:1]
        print(f"  - {tool['name']}: {first_line[0][:100] if first_line else ''}")


async def cmd_mcp_read_tests() -> None:
    auth = GoodBarberMcpAuth()
    mcp = GoodBarberMcpClient(auth)
    calls = [
        ("content_sections_article", "content_get", {"type": "section", "section_type": "article"}),
        ("content_sections_event", "content_get", {"type": "section", "section_type": "event"}),
        ("content_sections_map", "content_get", {"type": "section", "section_type": "map"}),
        ("content_articles", "content_get", {"type": "article", "per_page": 5}),
        ("preview_phone", "myapp_get_preview", {"device": "phone"}),
    ]
    try:
        await mcp.initialize()
        for name, tool, args in calls:
            try:
                result, ok = await mcp.call_tool(tool, args), True
            except AppError as exc:
                result, ok = exc.to_dict(), False
            result = redact_secrets(result)  # l'aperçu porte un jeton : jamais écrit sur disque
            dump(
                TESTS / f"mcp_{name}.json",
                {"at": now(), "tool": tool, "arguments": args, "ok": ok, "result": result},
            )
            text = (
                " ".join(c.get("text", "") for c in result.get("content", []) if c.get("type") == "text")
                if ok
                else ""
            )
            print(f"  {'✔' if ok else '✘'} {tool} {args} -> {(text or str(result))[:160]!r}")
    finally:
        await auth.client.aclose()


def _mcp_json(result: dict[str, Any]) -> dict[str, Any]:
    if isinstance(result.get("structuredContent"), dict):
        return result["structuredContent"]
    text = " ".join(c.get("text", "") for c in result.get("content", []) if c.get("type") == "text")
    try:
        return json.loads(text)
    except ValueError:
        return {"text": text}


async def cmd_mcp_write_tests() -> None:
    """Crée un article et un événement en BROUILLON (jamais publiés), puis les relit."""
    auth = GoodBarberMcpAuth()
    mcp = GoodBarberMcpClient(auth)
    tag = datetime.now(UTC).strftime("%H%M%S")
    try:
        await mcp.initialize()
        for kind, section_type in (("article", "article"), ("event", "event")):
            sections = _mcp_json(
                await mcp.call_tool("content_get", {"type": "section", "section_type": section_type})
            )
            section = sections["sections"][0]
            args: dict[str, Any] = {
                "type": kind,
                "title": f"[spike] {'Article' if kind == 'article' else 'Événement'} test {tag}",
                "category_ids": [section["categories"][0]["id"]],
                "status": "draft",
                "summary": "Contenu de test du spike P01 (brouillon, à supprimer).",
                "blocks": [{"kind": "text", "text": "Créé automatiquement par le spike P01, en brouillon."}],
            }
            if kind == "event":
                args.update(
                    {"starts_at": "2027-01-15T18:00:00+01:00", "ends_at": "2027-01-15T20:00:00+01:00"}
                )
            try:
                created, ok = await mcp.call_tool("content_add", args), True
            except AppError as exc:
                created, ok = exc.to_dict(), False
            readback = None
            data = _mcp_json(created) if ok else {}
            content_id = (data.get("item") or data).get("id")
            if ok and content_id:
                readback = _mcp_json(
                    await mcp.call_tool("content_get", {"type": kind, "content_id": content_id})
                )
            dump(
                TESTS / f"mcp_write_{kind}.json",
                {
                    "at": now(),
                    "tool": "content_add",
                    "arguments": args,
                    "ok": ok,
                    "result": created,
                    "readback": readback,
                },
            )
            status = (readback or {}).get("status") or json.dumps(readback, ensure_ascii=False)[:200]
            print(
                f"  {'✔' if ok else '✘'} content_add {kind} -> id={content_id} ; relecture : {status}"
                if ok
                else f"  ✘ content_add {kind} -> {created}"
            )
    finally:
        await auth.client.aclose()


def _find_section(data: dict[str, Any], section_id: int) -> dict[str, Any] | None:
    return next((s for s in data.get("sections", []) if str(s.get("id")) == str(section_id)), None)


async def cmd_p04_write_tests(gb: GoodBarberBuilderClient) -> None:
    """Écritures P04 (autorisées sur l'app de test) : rubrique masquée + article brouillon via MCP,
    palette appliquée, renommage de l'app. Tout est relu ; rien n'est supprimé ni publié."""
    tag = datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
    report: dict[str, Any] = {"tag": tag, "at": now(), "steps": []}

    def step(name: str, ok: bool, **data: Any) -> None:
        report["steps"].append({"step": name, "ok": ok, **data})
        print(f"  {'✔' if ok else '✘'} {name} {json.dumps(data, ensure_ascii=False)[:300]}")

    # 1. Rubrique articles masquée (Builder API)
    before = {s["id"] for s in await gb.list_sections()}
    options = {"type": "GBModuleTypeArticle", "title": f"[P04] Test {tag[-6:]}", "published": False}
    try:
        resp = await gb.call_function(
            app_target(), "content.add_section", options, idempotency_key=f"spike-p04-{tag}-section"
        )
        section_id = int(resp["created"]["id"])
        step(
            "add_section_hidden",
            True,
            options=options,
            journal_id=resp.get("journal_id"),
            section_id=section_id,
        )
    except AppError as exc:
        step("add_section_hidden", False, error=exc.to_dict())
        dump(TESTS / "p04_write_tests.json", report)
        return
    after = [s for s in await gb.list_sections() if s["id"] not in before]
    step("builder_readback", bool(after), created=after)

    # 2. Visibilité côté MCP de la rubrique masquée, et catégories
    auth = GoodBarberMcpAuth()
    mcp = GoodBarberMcpClient(auth)
    try:
        await mcp.initialize()
        found = None
        for any_source in (False, True):
            listing = _mcp_json(
                await mcp.call_tool(
                    "content_get", {"type": "section", "section_type": "article", "any_source": any_source}
                )
            )
            found = _find_section(listing, section_id)
            step(f"mcp_content_get_section_any_source_{any_source}", found is not None, section=found)
            if found:
                break
        app_view = _mcp_json(await mcp.call_tool("myapp_get_app", {}))
        dump(TESTS / "p04_myapp_get_app.json", app_view)
        text = json.dumps(app_view, ensure_ascii=False)
        step("mcp_myapp_get_app_mentions_section", str(section_id) in text, length=len(text))

        # 3. Article brouillon dans la rubrique masquée (si une catégorie est lisible)
        categories = (found or {}).get("categories") or []
        if categories:
            args = {
                "type": "article",
                "title": f"[P04] Article test {tag[-6:]}",
                "category_ids": [categories[0]["id"]],
                "status": "draft",
                "summary": "Test P04 (brouillon, à supprimer).",
                "blocks": [{"kind": "text", "text": "Créé par le spike P04 dans une rubrique masquée."}],
            }
            try:
                created = _mcp_json(await mcp.call_tool("content_add", args))
                content_id = (created.get("item") or created).get("id")
                readback = _mcp_json(
                    await mcp.call_tool("content_get", {"type": "article", "content_id": content_id})
                )
                step(
                    "mcp_content_add_draft_in_hidden_section",
                    bool(content_id),
                    content_id=content_id,
                    readback_status=readback.get("status"),
                )
            except AppError as exc:
                step("mcp_content_add_draft_in_hidden_section", False, error=exc.to_dict())
        else:
            step(
                "mcp_content_add_draft_in_hidden_section",
                False,
                reason="aucune catégorie lisible via MCP pour la rubrique masquée",
            )
    finally:
        await auth.client.aclose()

    # 4. Palette appliquée (Builder API) + relecture
    palette = {
        "palette.name": f"[P04] {tag[-6:]}",
        "palette.apply": True,
        "header.background_color": "#1F5E4B",
        "header.title_color": "#FFFFFF",
        "main.color_1": "#1F5E4B",
    }
    try:
        resp = await gb.call_function(
            app_target(), "colors.create_palette", palette, idempotency_key=f"spike-p04-{tag}-palette"
        )
        values = await gb.get_values(app_target(), "colors.apply_palette")
        dump(TESTS / "p04_colors_readback.json", values)
        step(
            "create_palette_apply_true",
            True,
            journal_id=resp.get("journal_id"),
            readback_header_background=json.dumps(values, ensure_ascii=False).count("#1F5E4B") > 0,
        )
    except AppError as exc:
        step("create_palette_apply_true", False, error=exc.to_dict())

    # 5. Nom de l'app (Builder API) + relecture
    try:
        current = await gb.get_values(app_target(), "preview_icon.update_name")
        dump(TESTS / "p04_name_before.json", current)
        name = f"Test P04 {tag[-6:]}"
        schema_keys = list((current.get("values") or {}).keys())
        key = next((k for k in schema_keys if "name" in k), None)
        if key is None:
            step("update_name", False, reason="clé de nom introuvable", keys=schema_keys)
        else:
            resp = await gb.call_function(
                app_target(), "preview_icon.update_name", {key: name}, idempotency_key=f"spike-p04-{tag}-name"
            )
            after_name = await gb.get_values(app_target(), "preview_icon.update_name")
            dump(TESTS / "p04_name_after.json", after_name)
            step(
                "update_name",
                name in json.dumps(after_name, ensure_ascii=False),
                key=key,
                journal_id=resp.get("journal_id"),
            )
    except AppError as exc:
        step("update_name", False, error=exc.to_dict())

    dump(TESTS / "p04_write_tests.json", report)
    print("Annulation possible : uv run python scripts/gb_spike.py undo --step <journal_id> --allow-write")


async def cmd_p04_visible_tests(gb: GoodBarberBuilderClient) -> None:
    """Variante retenue pour P04 (décision utilisateur, ADR-044) : rubrique créée VISIBLE + article PUBLIÉ via
    MCP sur l'app de test, puis relecture MCP. Aucune suppression, aucune publication sur les stores."""
    tag = datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
    report: dict[str, Any] = {"tag": tag, "at": now(), "steps": []}

    def step(name: str, ok: bool, **data: Any) -> None:
        report["steps"].append({"step": name, "ok": ok, **data})
        print(f"  {'✔' if ok else '✘'} {name} {json.dumps(data, ensure_ascii=False)[:300]}")

    options = {"type": "GBModuleTypeArticle", "title": f"[P04] Visible {tag[-6:]}", "published": True}
    try:
        resp = await gb.call_function(
            app_target(), "content.add_section", options, idempotency_key=f"spike-p04v-{tag}-section"
        )
        section_id = int(resp["created"]["id"])
        step(
            "add_section_visible",
            True,
            options=options,
            journal_id=resp.get("journal_id"),
            section_id=section_id,
        )
    except AppError as exc:
        step("add_section_visible", False, error=exc.to_dict())
        dump(TESTS / "p04_visible_tests.json", report)
        return
    state = next((s["state"] for s in await gb.list_sections() if s["id"] == section_id), None)
    step("builder_readback_state", state == "published", state=state)
    auth = GoodBarberMcpAuth()
    mcp = GoodBarberMcpClient(auth)
    try:
        await mcp.initialize()
        listing = _mcp_json(
            await mcp.call_tool("content_get", {"type": "section", "section_type": "article"})
        )
        found = _find_section(listing, section_id)
        categories = (found or {}).get("categories") or []
        step("mcp_section_listed_with_category", bool(categories), section=found)
        if categories:
            args = {
                "type": "article",
                "title": f"[P04] Article visible {tag[-6:]}",
                "category_ids": [categories[0]["id"]],
                "status": "published",
                "summary": "Test P04 : article publié sur l'app de test.",
                "blocks": [{"kind": "text", "text": "Créé par le spike P04 (contenu de test visible)."}],
            }
            try:
                created = _mcp_json(await mcp.call_tool("content_add", args))
                content_id = (created.get("item") or created).get("id")
                readback = _mcp_json(
                    await mcp.call_tool("content_get", {"type": "article", "content_id": content_id})
                )
                dump(
                    TESTS / "mcp_p04_content_add_published.json",
                    {
                        "at": now(),
                        "tool": "content_add",
                        "arguments": args,
                        "ok": bool(content_id),
                        "result": redact_secrets(created),
                        "readback": redact_secrets(readback),
                    },
                )
                step(
                    "mcp_content_add_published",
                    bool(content_id),
                    content_id=content_id,
                    readback_status=readback.get("status"),
                )
            except AppError as exc:
                step("mcp_content_add_published", False, error=exc.to_dict())
    finally:
        await auth.client.aclose()
    dump(TESTS / "p04_visible_tests.json", report)


async def cmd_p04_title_test(gb: GoodBarberBuilderClient) -> None:
    """Titre affiché dans le header (general.update_design, title.text) + relecture des valeurs."""
    tag = datetime.now(UTC).strftime("%H%M%S")
    options = {"title.text": f"Test P04 {tag}"}
    try:
        resp = await gb.call_function(
            app_target(), "general.update_design", options, idempotency_key=f"spike-p04-title-{tag}"
        )
        values = await gb.get_values(app_target(), "general.update_design")
        ok = options["title.text"] in json.dumps(values, ensure_ascii=False)
        entry = {
            "at": now(),
            "function": "general.update_design",
            "target": app_target(),
            "options": options,
            "ok": ok,
            "response": resp,
            "readback_contains_title": ok,
        }
    except AppError as exc:
        entry = {
            "at": now(),
            "function": "general.update_design",
            "target": app_target(),
            "options": options,
            "ok": False,
            "response": exc.to_dict(),
        }
    dump(TESTS / "write_p04_update_design_title.json", entry)
    print(
        f"  {'✔' if entry['ok'] else '✘'} general.update_design {options} journal_id="
        f"{entry['response'].get('journal_id')}"
    )


async def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument(
        "command",
        choices=[
            "catalog",
            "read-tests",
            "capabilities",
            "write-tests",
            "undo",
            "mcp-login",
            "mcp-catalog",
            "mcp-read-tests",
            "mcp-write-tests",
            "p04-write-tests",
            "p04-visible-tests",
            "p04-title-test",
        ],
    )
    parser.add_argument("--allow-write", action="store_true")
    parser.add_argument("--step", type=int)
    args = parser.parse_args()
    if args.command == "capabilities":
        cmd_capabilities()
        return
    if args.command == "mcp-login":
        await cmd_mcp_login()
        return
    if args.command == "mcp-catalog":
        await cmd_mcp_catalog()
        return
    if args.command == "mcp-read-tests":
        await cmd_mcp_read_tests()
        return
    if args.command == "mcp-write-tests":
        if not args.allow_write:
            raise SystemExit("Écriture refusée : relancer avec --allow-write (app de test uniquement).")
        await cmd_mcp_write_tests()
        return
    if (
        args.command in ("write-tests", "undo", "p04-write-tests", "p04-visible-tests", "p04-title-test")
        and not args.allow_write
    ):
        raise SystemExit("Écriture refusée : relancer avec --allow-write (app de test uniquement).")
    gb = GoodBarberBuilderClient()
    try:
        if args.command == "catalog":
            await cmd_catalog(gb)
        elif args.command == "read-tests":
            await cmd_read_tests(gb)
        elif args.command == "write-tests":
            await cmd_write_tests(gb)
        elif args.command == "p04-write-tests":
            await cmd_p04_write_tests(gb)
        elif args.command == "p04-visible-tests":
            await cmd_p04_visible_tests(gb)
        elif args.command == "p04-title-test":
            await cmd_p04_title_test(gb)
        elif args.command == "undo":
            if args.step is None:
                raise SystemExit("--step obligatoire")
            await cmd_undo(gb, args.step)
    finally:
        await gb.aclose()


if __name__ == "__main__":
    asyncio.run(main())
