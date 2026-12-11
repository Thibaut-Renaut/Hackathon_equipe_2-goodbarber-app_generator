# ruff: noqa: E501
"""Tests réels des réglages de design GoodBarber (ADR-077), sur l'app DE TEST.

    uv run python scripts/gb_design_tests.py --allow-write

Pour chaque fonction : valeurs avant, écriture (Idempotency-Key), relecture, verdict (toutes les options
relues à l'identique). Trace : data/goodbarber/tests/live_design_<horodatage>.json, lue par
`gb_spike.py capabilities` (champ `function` de chaque étape réussie).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings  # noqa: E402
from app.core.errors import AppError  # noqa: E402
from app.providers.goodbarber import GoodBarberBuilderClient, app_target, section_target  # noqa: E402

TESTS = get_settings().data_dir / "goodbarber" / "tests"

APP_TESTS: list[tuple[str, dict[str, Any]]] = [
    ("design_haptics.update_design", {"list_opening_effect": "cover", "appearance_effect.enabled": True,
                                      "haptic_feedback.enabled": True}),
    ("design_spacing.update_design", {"density": "spacious"}),
    ("design_thumbnails.update_design", {"thumbnails.shape": "rounded", "pictures.hover_effect": "zoom"}),
    ("design_buttons.update_design", {"buttons.shape": "round"}),
    ("general.update_design", {"header.template": "medium", "header.scroll_effect": "resizing",
                               "title.alignment": "center"}),
    ("colors.create_palette", {"palette.name": "design test", "palette.apply": True,
                               "app.background_color": "#FBF7F0", "buttons.level1_background_color": "#9CAF88",
                               "buttons.level1_text_color": "#FFFFFF", "menu.background_color": "#FBF7F0",
                               "menu.enabled_color": "#9CAF88", "menu.disabled_color": "#10333F"}),
]  # fmt: skip
# (type de rubrique GoodBarber, fonction, options) : appliqué à la première rubrique de ce type
SECTION_TESTS: list[tuple[str, str, dict[str, Any]]] = [
    ("GBModuleTypeArticle", "article.list.change_template", {"template": "GBArticleListTemplateTypeVisualCard"}),
    ("GBModuleTypeArticle", "article.page.change_template", {"template": "GBArticleDetailTemplateTypeToolBarUp"}),
    ("GBModuleTypeMaps", "maps.list_2.change_template", {"template": "GBMapsListTemplateTypeVisual"}),
    ("GBModuleTypeMaps", "maps.list.update_design", {"pin.style": "/assets/img/gbpreview/mask/map-pin3.png",
                                                     "pin.color": "#9CAF88"}),
    ("GBModuleTypeMaps", "maps.page.change_template", {"template": "GBMapsDetailTemplateTypeGrenadine"}),
    ("GBModuleTypePhoto", "photo.list.change_template", {"template": "GBPhotoListTemplateTypePinterest"}),
    ("GBModuleTypeAgenda", "agenda.list.change_template", {"template": "GBAgendaListTemplateTypeExpandable"}),
    ("GBModuleTypeAgenda", "agenda.page.change_template", {"template": "GBEventContentTemplateTypeBanner"}),
    ("GBModuleTypeAbout", "about.list.change_template", {"template": "GBAboutListTemplateTypeBannerImageAndTitle"}),
]  # fmt: skip


def _values(resp: dict[str, Any]) -> dict[str, Any]:
    return {k: (v.get("value") if isinstance(v, dict) else v) for k, v in (resp.get("values") or {}).items()}


def _same(a: Any, b: Any) -> bool:
    if isinstance(a, str) and isinstance(b, str):
        return a.strip().casefold() == b.strip().casefold()
    return a == b


async def run(gb: GoodBarberBuilderClient, tag: str) -> list[dict[str, Any]]:
    steps: list[dict[str, Any]] = []
    sections = await gb.list_sections()
    plan = [(app_target(), fn, opts) for fn, opts in APP_TESTS]
    for kind, fn, opts in SECTION_TESTS:
        section = next((s for s in sections if s.get("section_type") == kind), None)
        if section is None:
            steps.append({"step": fn, "function": fn, "ok": False, "error": f"aucune rubrique {kind}"})
            continue
        plan.append((section_target(section["id"]), fn, opts))
    for n, (target, fn, opts) in enumerate(plan):
        entry: dict[str, Any] = {"step": fn, "function": fn, "target": target, "options": opts}
        try:
            entry["before"] = _values(await gb.get_values(target, fn))
            resp = await gb.call_function(target, fn, opts, idempotency_key=f"design-{tag}-{n}")
            entry["journal_id"] = resp.get("journal_id")
            after = _values(await gb.get_values(target, fn))
            compared = {k: v for k, v in opts.items() if k not in ("palette.name", "palette.apply")}
            if fn == "colors.create_palette":
                after = _values(await gb.get_values(target, "colors.apply_palette"))
            entry["readback"] = {k: after.get(k) for k in compared}
            entry["ok"] = all(_same(after.get(k), v) for k, v in compared.items())
        except AppError as exc:
            entry["ok"], entry["error"] = False, exc.to_dict()
        steps.append(entry)
        print(
            f"  {'✔' if entry['ok'] else '✘'} {target} {fn} {json.dumps(entry.get('readback') or entry.get('error'), ensure_ascii=False)[:200]}"
        )
    return steps


async def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--allow-write", action="store_true")
    if not parser.parse_args().allow_write:
        raise SystemExit("Écriture refusée : relancer avec --allow-write (app de test uniquement).")
    tag = datetime.now(UTC).strftime("%Y%m%dT%H%M%S")
    gb = GoodBarberBuilderClient()
    try:
        steps = await run(gb, tag)
    finally:
        await gb.aclose()
    TESTS.mkdir(parents=True, exist_ok=True)
    path = TESTS / f"live_design_{tag}.json"
    path.write_text(json.dumps({"tag": tag, "steps": steps}, ensure_ascii=False, indent=2), "utf-8")
    print("Trace :", path)


if __name__ == "__main__":
    asyncio.run(main())
