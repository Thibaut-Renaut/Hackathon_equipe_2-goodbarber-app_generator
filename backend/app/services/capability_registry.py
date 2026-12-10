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
        """Contenus créables automatiquement : rubriques articles (MCP content_add testé, ADR-044)
        seulement."""
        return (
            self.realizable(section_type)
            and self.component(section_type) == ARTICLE_COMPONENT
            and self.allowed(CONTENT_ADD)
        )

    def validate_arguments(self, capability_id: str, arguments: dict[str, Any]) -> list[str]:
        schema = self.capability(capability_id)["input_schema"]
        validator = Draft202012Validator(schema)
        return [
            f"{'/'.join(map(str, e.absolute_path)) or '<racine>'}: {e.message}"
            for e in sorted(validator.iter_errors(arguments), key=lambda e: list(e.absolute_path))
        ]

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
