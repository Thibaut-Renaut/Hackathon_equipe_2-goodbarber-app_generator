"""Capability Registry GoodBarber (issu du spike P01) : chargement, validation, requêtes.

Le registre est la SEULE source des capacités utilisables (CLAUDE.md) : une opération de sync ne peut viser
qu'une capacité présente ici avec `allowed_in_sync = true` (testée en réel, ni suppression ni publication).
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

from app.contracts.schema_registry import validate
from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode


def latest_registry_path(data_dir: Path | None = None) -> Path:
    folder = (data_dir or get_settings().data_dir) / "goodbarber"
    candidates = sorted(
        folder.glob("capabilities_v*.json"),
        key=lambda p: int(m.group(1)) if (m := re.search(r"_v(\d+)\.json$", p.name)) else 0,
    )
    if not candidates:
        raise AppError(
            ErrorCode.not_found,
            "Registre des capacités GoodBarber absent (data/goodbarber/capabilities_v*.json) : copier le dossier "  # noqa: E501
            "data/goodbarber/ de la machine du spike ou relancer gb_spike.py capabilities (voir RECAP.md)",
        )
    return candidates[-1]


ARTICLE_COMPONENT = "GBModuleTypeArticle"
ADD_SECTION = "cap_content_add_section"
CONTENT_ADD = "cap_mcp_content_add"
CONTENT_GET = "cap_mcp_content_get"
CREATE_PALETTE = "cap_colors_create_palette"
UPDATE_NAME = "cap_preview_icon_update_name"
UPDATE_DESIGN = "cap_general_update_design"
GET_PREVIEW = "cap_mcp_myapp_get_preview"
APPLY_FONTS = "cap_fonts_apply_palette"
NAVIGATION_MODE = "cap_navigation_change_mode"
# Design (ADR-077), testés en réel (data/goodbarber/tests/live_design_*.json).
# Réglages de l'app (cible apps/{id}) : relus par la même fonction.
APP_DESIGN = {
    "cap_design_haptics_update_design": "design_haptics.update_design",
    "cap_design_spacing_update_design": "design_spacing.update_design",
    "cap_design_thumbnails_update_design": "design_thumbnails.update_design",
    "cap_design_buttons_update_design": "design_buttons.update_design",
}
# Réglages d'une rubrique (cible sections/{id}, argument réservé `$target`) : relus par la même fonction.
SECTION_DESIGN = {
    "cap_article_page_change_template": "article.page.change_template",
    "cap_maps_page_change_template": "maps.page.change_template",
    "cap_agenda_page_change_template": "agenda.page.change_template",
    "cap_about_list_change_template": "about.list.change_template",
    # listes des rubriques (variété des mises en page, ADR-082)
    "cap_article_list_change_template": "article.list.change_template",
    "cap_photo_list_change_template": "photo.list.change_template",
    "cap_maps_list_update_design": "maps.list.update_design",
    # bloc d'accueil (widget) d'une rubrique article : id = bloc `content` de myapp_get_app (page = rubrique)
    "cap_widget_article_widget_change_template": "widget_article.widget.change_template",
    "cap_widget_article_widget_immersive_story_slide_condensed_update_design": (
        "widget_article.widget.immersive_story_slide_condensed.update_design"
    ),
}
HOME_BLOCK_MARKER = "$home_block_of"
# Réglages par le MCP (myapp_change, brouillon annulable), testés en réel (live_menu_*, live_mcp_home_*) :
# logo par URL, description du header, bloc texte d'accueil (titre, texte, bouton), icônes d'onglets.
MCP_CHANGE = "cap_mcp_myapp_change"
MENU_ITEM_MARKER = "$menu_item_of"  # onglet (menu item) de la rubrique, lu dans myapp_get_app
HOME_TEXT_MARKER = "$home_text_block"  # bloc « about » de l'accueil (créé par myapp_add s'il n'existe pas)
SEARCH_TAB_MARKER = "$search_tab"  # onglet de la page de recherche du template (ADR-082)
TARGET_KEY = "$target"
# Écritures que l'exécuteur sait relire avant/après (read_before_write) : seules celles-ci sont exécutables,
# qu'elles viennent des règles ou de l'agent sync_mapper (ADR-073, ADR-075).
EXECUTABLE_WRITES = (
    ADD_SECTION,
    CONTENT_ADD,
    CREATE_PALETTE,
    UPDATE_DESIGN,
    UPDATE_NAME,
    APPLY_FONTS,
    NAVIGATION_MODE,
    *APP_DESIGN,
    *SECTION_DESIGN,
    MCP_CHANGE,
)
# Rubrique GoodBarber → type de contenu MCP (content_get type=section / content_add type), testé en réel
# (data/goodbarber/tests/live_*.json). Les rubriques à catégorie reçoivent leurs contenus par category_ids ;
# la galerie par section_id ; la page À propos par content_id = id de la rubrique (type page).
CONTENT_KIND = {
    "GBModuleTypeArticle": "article",
    "GBModuleTypeAgenda": "event",
    "GBModuleTypeMaps": "map",
    "GBModuleTypePhoto": "photo",
    "GBModuleTypeAbout": "page",
}
CATEGORY_KINDS = ("article", "event", "map")
_DESCRIPTION_LIMIT = 220


class CapabilityRegistry:
    def __init__(self, data: dict[str, Any], path: Path | None = None) -> None:
        errors = validate("goodbarber-capabilities", data)
        if errors:
            raise AppError(
                ErrorCode.schema_validation, "Registre GoodBarber invalide : " + " ; ".join(errors[:3])
            )
        self.data = data
        self.path = path
        self._by_id = {c["capability_id"]: c for c in data["capabilities"]}
        self._support = {s["section_type"]: s for s in data["section_type_support"]}

    @classmethod
    def load(cls, path: Path | None = None) -> CapabilityRegistry:
        path = path or latest_registry_path()
        return cls(json.loads(path.read_text(encoding="utf-8")), path)

    def capability(self, capability_id: str) -> dict[str, Any]:
        if capability_id not in self._by_id:
            raise AppError(ErrorCode.not_found, f"Capacité inconnue du registre : {capability_id}")
        return self._by_id[capability_id]

    def has(self, capability_id: str) -> bool:
        return capability_id in self._by_id

    def by_tool(self, tool_name: str) -> dict[str, Any] | None:
        return next((c for c in self.data["capabilities"] if c["tool_name"] == tool_name), None)

    def allowed(self, capability_id: str) -> bool:
        cap = self._by_id.get(capability_id)
        return bool(cap and cap["allowed_in_sync"] and cap["operation_type"] not in ("delete", "publish"))

    def support(self, section_type: str) -> dict[str, Any]:
        return self._support.get(section_type) or {
            "section_type": section_type,
            "support": "unknown",
            "goodbarber_component_name": None,
            "capability_refs": [],
        }

    def realizable(self, section_type: str) -> bool:
        """Type de rubrique réalisable automatiquement (support direct/approximate ET capacité autorisée)."""
        entry = self.support(section_type)
        if entry["support"] not in ("direct", "approximate"):
            return False
        if section_type == "home":
            return True  # fournie par le template
        return any(self.allowed(ref) for ref in entry.get("capability_refs", []))

    def component(self, section_type: str) -> str | None:
        return self.support(section_type).get("goodbarber_component_name")

    def content_automatable(self, section_type: str) -> bool:
        """Contenus créables automatiquement : rubriques dont le type de contenu MCP a été testé en réel
        (articles, événements, lieux, galerie, page À propos : ADR-044, ADR-075)."""
        return (
            self.realizable(section_type)
            and self.component(section_type) in CONTENT_KIND
            and self.allowed(CONTENT_ADD)
        )

    def validate_arguments(self, capability_id: str, arguments: dict[str, Any]) -> list[str]:
        schema = self.capability(capability_id)["input_schema"]
        validator = Draft202012Validator(schema)
        arguments = {k: v for k, v in arguments.items() if k != TARGET_KEY}  # cible, pas une option
        return [
            f"{'/'.join(map(str, e.absolute_path)) or '<racine>'}: {e.message}"
            for e in sorted(validator.iter_errors(arguments), key=lambda e: list(e.absolute_path))
        ]

    def executable(self, capability_id: str) -> bool:
        """Autorisée en sync ET relisible par l'exécuteur (vérification avant/après écriture)."""
        return capability_id in EXECUTABLE_WRITES and self.allowed(capability_id)

    def capability_table(self) -> str:
        """Table pour le prompt sync_mapper : capacités exécutables seulement, input_schema réel (descriptions
        abrégées pour l'affichage ; la validation utilise toujours le schéma complet)."""

        def short(value: Any) -> Any:
            if isinstance(value, dict):
                return {
                    k: (v[:_DESCRIPTION_LIMIT] + "…")
                    if k == "description" and isinstance(v, str) and len(v) > _DESCRIPTION_LIMIT
                    else short(v)
                    for k, v in value.items()
                    if k not in ("title", "example", "examples")
                }
            if isinstance(value, list):
                return [short(v) for v in value]
            return value

        lines = []
        for cap in self.data["capabilities"]:
            # réglages de rubrique : posés par les règles seules (cible = rubrique du plan)
            if not self.executable(cap["capability_id"]) or cap["capability_id"] in (
                *SECTION_DESIGN,
                MCP_CHANGE,
            ):
                continue
            constraints = cap.get("constraints")
            lines.append(
                f"{cap['capability_id']} | {cap['operation_type']} | {cap['target_object']} | "
                f"{json.dumps(short(cap['input_schema']), ensure_ascii=False)} | "
                f"{constraints if isinstance(constraints, str) else '; '.join(constraints or [])} | "
                f"allowed_in_sync={cap['allowed_in_sync']}"
            )
        return "\n".join(lines)

    def support_table(self) -> str:
        """Table pour les prompts : type | support | rubrique créable | contenus créables | notes."""
        lines = [
            "section_type | support GoodBarber | rubrique créable automatiquement | contenus créables "
            "automatiquement | notes"
        ]
        for entry in self.data["section_type_support"]:
            st = entry["section_type"]
            lines.append(
                f"{st} | {entry['support']} | {'oui' if self.realizable(st) else 'non'} | "
                f"{'oui' if self.content_automatable(st) else 'non (structure seule)'} | {entry.get('notes') or '—'}"  # noqa: E501
            )
        return "\n".join(lines)
