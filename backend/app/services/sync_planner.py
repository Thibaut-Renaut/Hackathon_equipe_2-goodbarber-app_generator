"""SyncPlanner — blueprint + Capability Registry → `goodbarber-sync-plan` (règles seulement, version P04).

- mapping par règles : `section_type_support` du registre (direct / approximate) ; rien d'autre n'est
  inventé ;
- opérations limitées aux capacités `allowed_in_sync` (testées en réel) ; arguments validés contre leur
  `input_schema` (dry-run) avant toute approbation ;
- état distant relu avant planification (snapshot) : une rubrique déjà présente (même titre, même type) n'est
  pas recréée ;
- clé d'idempotence stable : `<project>:<élément>:<action>` ;
- contenus : `content_add` dans la catégorie de la rubrique créée, résolue à l'exécution (marqueur
  `{"$category_of": op_id}`, ADR-045) ; rubriques créées visibles et articles publiés sur l'app de TEST après
  approbation humaine (ADR-044). Jamais de suppression ni de publication sur les stores.
P09 ajoute l'agent `sync_mapper` pour les cas non couverts par les règles.
"""

from __future__ import annotations

import html
import re
from typing import Any

from app.contracts.schema_registry import schema_version, validate
from app.core.errors import AppError, ErrorCode
from app.core.ids import new_id
from app.services.capability_registry import (
    ADD_SECTION,
    CONTENT_ADD,
    CREATE_PALETTE,
    UPDATE_DESIGN,
    UPDATE_NAME,
    CapabilityRegistry,
)

CATEGORY_MARKER = "$category_of"
SAMPLE_CATEGORY_ID = 1  # valeur de dry-run pour valider le schéma avant résolution réelle
_HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")


def _safe_name(text: str, limit: int) -> str:
    cleaned = re.sub(r"[@#<>]", "", " ".join(text.split())).strip()
    return cleaned[:limit].rstrip() or "App"


def markdown_to_html(text: str | None) -> str:
    """Markdown simple → HTML attendu par le bloc texte GoodBarber (paragraphes, listes, titres, gras)."""
    if not text or not text.strip():
        return ""
    blocks = re.split(r"\n\s*\n", text.strip())
    out = []
    for block in blocks:
        lines = [line.strip() for line in block.splitlines() if line.strip()]
        if all(re.match(r"^[-*] ", line) for line in lines):
            items = "".join(f"<li>{_inline(line[2:])}</li>" for line in lines)
            out.append(f"<ul>{items}</ul>")
        elif len(lines) == 1 and (m := re.match(r"^(#{1,3})\s+(.*)$", lines[0])):
            level = 2 if len(m.group(1)) <= 2 else 3
            out.append(f"<h{level}>{_inline(m.group(2))}</h{level}>")
        else:
            out.append("<p>" + "<br>".join(_inline(line) for line in lines) + "</p>")
    return "".join(out)


def _inline(text: str) -> str:
    escaped = html.escape(text, quote=False)
    return re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", escaped)


def resolve_markers(arguments: dict[str, Any], categories: dict[str, int]) -> dict[str, Any]:
    """Remplace {"$category_of": op_id} par l'id de catégorie réel (ou lève si inconnu)."""

    def walk(value: Any) -> Any:
        if isinstance(value, dict):
            if set(value) == {CATEGORY_MARKER}:
                op = value[CATEGORY_MARKER]
                if op not in categories:
                    raise AppError(
                        ErrorCode.ambiguous_remote_state,
                        f"Catégorie de la rubrique créée par {op} introuvable",
                        False,
                        "goodbarber",
                    )
                return categories[op]
            return {k: walk(v) for k, v in value.items()}
        if isinstance(value, list):
            return [walk(v) for v in value]
        return value

    return walk(arguments)


class SyncPlanner:
    def __init__(self, registry: CapabilityRegistry) -> None:
        self.registry = registry

    def _op(
        self,
        ops: list[dict[str, Any]],
        project_id: str,
        capability_id: str,
        arguments: dict[str, Any],
        element: str,
        action: str,
        effect: str,
        depends_on: list[str] | None = None,
    ) -> dict[str, Any]:
        cap = self.registry.capability(capability_id)
        if not self.registry.allowed(capability_id):
            raise AppError(
                ErrorCode.policy_denied, f"Capacité non autorisée en sync : {capability_id}", False
            )
        dry = resolve_markers(arguments, {d: SAMPLE_CATEGORY_ID for d in depends_on or []})
        errors = self.registry.validate_arguments(capability_id, dry)
        op = {
            "op_id": new_id("op"),
            "order": len(ops) + 1,
            "depends_on": depends_on or [],
            "capability_ref": capability_id,
            "tool_name": cap["tool_name"],
            "operation_type": cap["operation_type"] if cap["operation_type"] != "publish" else "other",
            "arguments": arguments,
            "arguments_valid": not errors,
            "idempotency_key": f"{project_id}:{element}:{action}",
            "target_element": element,
            "expected_effect": effect,
            "status": "planned",
            "result": {
                "remote_id": None,
                "response_path": None,
                "error_code": "schema_validation" if errors else None,
                "error_message": "; ".join(errors[:3]) if errors else None,
                "executed_at": None,
                "verified_at": None,
                "verification_note": None,
            },
        }
        ops.append(op)
        return op

    def plan(
        self,
        *,
        project_id: str,
        version: int,
        blueprint: dict[str, Any],
        blueprint_ref: str,
        registry_ref: str,
        contents: dict[str, dict[str, Any]],
        remote_sections: list[dict[str, Any]],
        snapshot_path: str | None,
    ) -> dict[str, Any]:
        ops: list[dict[str, Any]] = []
        mappings: list[dict[str, Any]] = []
        checklist: list[dict[str, Any]] = []
        remote_id_map: dict[str, str] = {}
        name = blueprint["app_identity"]["name"]

        # 1. Identité : nom de l'app (icône/back office) + titre affiché dans le header
        self._op(
            ops,
            project_id,
            UPDATE_NAME,
            {"app.name": _safe_name(name, 32)},
            "app_identity.name",
            "rename",
            f"Nom de l'app : « {_safe_name(name, 32)} »",
        )
        self._op(
            ops,
            project_id,
            UPDATE_DESIGN,
            {"title.text": _safe_name(name, 30)},
            "app_identity.header_title",
            "set_title",
            f"Titre du header : « {_safe_name(name, 30)} »",
        )
        mappings.append(
            {
                "blueprint_element": "app_identity.name",
                "mapping_status": "direct",
                "capability_refs": [UPDATE_NAME, UPDATE_DESIGN],
                "chosen_alternative": None,
                "rationale": "Nom sous l'icône + titre texte du header (testés en réel)",
                "decided_by": "rule",
            }
        )

        # 2. Thème : palette créée et appliquée
        colors = blueprint["theme"]["colors"]
        header_bg = colors.get("navbar_bg") or colors["primary"]
        header_text = colors.get("navbar_text") or colors.get("text_on_primary") or "#FFFFFF"
        palette = {"palette.name": _safe_name(name, 30), "palette.apply": True}
        for key, value in (
            ("header.background_color", header_bg),
            ("header.title_color", header_text),
            ("main.color_1", colors["primary"]),
        ):
            if isinstance(value, str) and _HEX.match(value):
                palette[key] = value.upper()
        self._op(
            ops,
            project_id,
            CREATE_PALETTE,
            palette,
            "theme.colors",
            "apply_palette",
            f"Palette appliquée : header {palette.get('header.background_color')}, principale "
            f"{palette.get('main.color_1')}",
        )
        mappings.append(
            {
                "blueprint_element": "theme.colors",
                "mapping_status": "direct",
                "capability_refs": [CREATE_PALETTE],
                "chosen_alternative": None,
                "rationale": "Palette personnalisée appliquée (palette.apply=true, testé en réel)",
                "decided_by": "rule",
            }
        )
        checklist.append(
            {
                "task": "Vérifier les polices dans Design > Polices",
                "reason": "fonts.apply_palette non testé en réel : non automatisé en P04",
                "blueprint_element": "theme.fonts",
                "done": False,
                "estimated_minutes": 3,
            }
        )

        # 3. Rubriques et contenus
        remote_by_title = {(s.get("name") or "").strip().casefold(): s for s in remote_sections}
        for section in blueprint["sections"]:
            sid, st = section["section_id"], section["section_type"]
            entry = self.registry.support(st)
            if st == "home":
                mappings.append(
                    {
                        "blueprint_element": sid,
                        "mapping_status": "direct",
                        "capability_refs": [],
                        "chosen_alternative": None,
                        "rationale": "Accueil fourni par le template",
                        "decided_by": "rule",
                    }
                )
                continue
            component = entry.get("goodbarber_component_name")
            if entry["support"] not in ("direct", "approximate") or not self.registry.realizable(st):
                mappings.append(
                    {
                        "blueprint_element": sid,
                        "mapping_status": "manual_required"
                        if entry["support"] == "manual_required"
                        else "unsupported",
                        "capability_refs": [],
                        "chosen_alternative": None,
                        "rationale": entry.get("notes") or "Type non réalisable",
                        "decided_by": "rule",
                    }
                )
                checklist.append(
                    {
                        "task": f"Créer à la main la rubrique « {section['title']} »",
                        "reason": entry.get("notes") or "non automatisable",
                        "blueprint_element": sid,
                        "done": False,
                        "estimated_minutes": 10,
                    }
                )
                continue
            title = section["title"]
            existing = remote_by_title.get(title.strip().casefold())
            mappings.append(
                {
                    "blueprint_element": sid,
                    "mapping_status": entry["support"],
                    "capability_refs": [ADD_SECTION],
                    "chosen_alternative": component if entry["support"] == "approximate" else None,
                    "rationale": entry.get("notes") or "",
                    "decided_by": "rule",
                }
            )
            if existing and existing.get("section_type") == component:
                remote_id_map[sid] = str(existing["id"])
                section_op = None
                note = f"Rubrique déjà présente (id {existing['id']}) : non recréée"
                checklist.append(
                    {
                        "task": f"Vérifier la rubrique existante « {title} »",
                        "reason": note,
                        "blueprint_element": sid,
                        "done": False,
                        "estimated_minutes": 1,
                    }
                )
            else:
                section_op = self._op(
                    ops,
                    project_id,
                    ADD_SECTION,
                    {"type": component, "title": title, "published": True},
                    sid,
                    "add_section",
                    f"Rubrique « {title} » ({component}) créée et visible",
                )
            if not self.registry.content_automatable(st):
                if section["content_refs"]:
                    checklist.append(
                        {
                            "task": f"Remplir la rubrique « {title} »",
                            "reason": f"contenus {component} non automatisés en P04",
                            "blueprint_element": sid,
                            "done": False,
                            "estimated_minutes": 5,
                        }
                    )
                continue
            if section_op is None:
                checklist.append(
                    {
                        "task": f"Ajouter les contenus de « {title} » dans la rubrique existante",
                        "reason": "rubrique préexistante : catégorie non créée par ce plan",
                        "blueprint_element": sid,
                        "done": False,
                        "estimated_minutes": 5,
                    }
                )
                continue
            for content_ref in section["content_refs"]:
                item = contents[content_ref]
                body = markdown_to_html(item.get("body")) or (
                    f"<p>{html.escape(item['summary'])}</p>" if item.get("summary") else ""
                )
                args: dict[str, Any] = {
                    "type": "article",
                    "title": item["title"][:250],
                    "category_ids": [{CATEGORY_MARKER: section_op["op_id"]}],
                    "status": "published",
                }
                if item.get("summary"):
                    args["summary"] = item["summary"]
                if body:
                    args["blocks"] = [{"kind": "text", "text": body}]
                self._op(
                    ops,
                    project_id,
                    CONTENT_ADD,
                    args,
                    f"{sid}:{content_ref}",
                    "content_add",
                    f"Article « {item['title'][:60]} » publié dans « {title} »",
                    depends_on=[section_op["op_id"]],
                )

        invalid = [op for op in ops if not op["arguments_valid"]]
        plan = {
            "schema_version": schema_version("goodbarber-sync-plan"),
            "project_id": project_id,
            "version": version,
            "blueprint_ref": blueprint_ref,
            "capability_registry_ref": registry_ref,
            "status": "dry_run_failed" if invalid else "awaiting_approval",
            "remote_state_snapshot_path": snapshot_path,
            "mappings": mappings,
            "operations": ops,
            "remote_id_map": remote_id_map,
            "manual_checklist": checklist,
            "approval": None,
            "preview": None,
        }
        errors = validate("goodbarber-sync-plan", plan)
        if errors:
            raise AppError(
                ErrorCode.schema_validation, "goodbarber-sync-plan invalide : " + " ; ".join(errors[:5])
            )
        return plan
