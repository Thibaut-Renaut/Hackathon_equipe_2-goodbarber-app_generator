"""SyncPlanner — blueprint + Capability Registry → `goodbarber-sync-plan` (dry-run, diff, checklist).

1. Règles d'abord (version P04) : `section_type_support` du registre (direct / approximate), puis les
   `fallback_section_types` du blueprint pour un type non réalisable ; rien d'autre n'est inventé.
2. Ce que les règles ne mappent pas (rubrique non réalisable sans fallback) devient un élément « en
   attente » : repli manuel par défaut, proposé à l'agent `sync_mapper` (P09) quand un LLM est disponible.
   Ses propositions sont VÉRIFIÉES ici (`merge_agent`) : capacité du registre, autorisée en sync et
   relisible par l'exécuteur ; `arguments_json` parsé puis validé contre l'`input_schema` réel ; ni
   suppression, ni publication (contenus en `draft`), ni identifiant inventé (catégorie désignée par la
   rubrique du blueprint) ; dépendances par `depends_on_orders`. Une proposition invalide est REJETÉE et
   tracée (`rejected_proposals`), jamais corrigée ; l'élément retombe alors en tâche manuelle.
3. État distant relu avant planification (snapshot : rubriques + valeurs de design) : une rubrique déjà
   présente n'est pas recréée ; le diff lisible (créations / mises à jour / inchangé / manuel) est calculé
   contre ce snapshot.
Clé d'idempotence stable : `<project>:<élément>:<action>`. Contenus des règles : `content_add` dans la
catégorie de la rubrique créée, résolue à l'exécution (marqueur `{"$category_of": op_id}`, ADR-045) ;
rubriques visibles et articles publiés sur l'app de TEST après approbation humaine (ADR-044).
ADR-075 : polices, mode de navigation, agenda / carte / galerie / page À propos / liens, et images réelles
(URL publiques des assets réutilisables, réhébergées par GoodBarber) ; galerie et page À propos désignées
par la rubrique créée (marqueur `{"$section_of": op_id}`, résolu en id distant à l'exécution).
"""

from __future__ import annotations

import hashlib
import html
import json
import re
from dataclasses import dataclass, field
from typing import Any

from app.contracts.schema_registry import schema_version, validate
from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.core.ids import new_id
from app.services.capability_registry import (
    ADD_SECTION,
    APP_DESIGN,
    APPLY_FONTS,
    CONTENT_ADD,
    CONTENT_KIND,
    CREATE_PALETTE,
    HOME_BLOCK_MARKER,
    HOME_TEXT_MARKER,
    MCP_CHANGE,
    MENU_ITEM_MARKER,
    NAVIGATION_MODE,
    SEARCH_TAB_MARKER,
    SECTION_DESIGN,
    TARGET_KEY,
    UPDATE_DESIGN,
    UPDATE_NAME,
    CapabilityRegistry,
)

CATEGORY_MARKER = "$category_of"
SECTION_MARKER = "$section_of"
SAMPLE_CATEGORY_ID = 1  # valeur de dry-run pour valider le schéma avant résolution réelle
_HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")
# Fonction Builder relue pour comparer l'état voulu à l'état distant (diff, lecture avant écriture).
VALUES_FUNCTION = {
    CREATE_PALETTE: "colors.apply_palette",
    UPDATE_NAME: "preview_icon.update_name",
    UPDATE_DESIGN: "general.update_design",
    APPLY_FONTS: "fonts.apply_palette",
    NAVIGATION_MODE: "navigation.change_mode",
    **APP_DESIGN,
}
# Navigation du blueprint → mode GoodBarber (valeurs de l'enum réel de navigation.change_mode).
NAVIGATION = {
    "tab_bar": "GBRootControllerTypeTabBar",
    "tab_bar_with_more": "GBRootControllerTypeTabBar",
    "side_menu": "GBRootControllerTypeSwipe",
    "grid_home": "GBRootControllerTypeGrid",
}
# Bloc `design` du blueprint (vocabulaire neutre) → valeurs réelles GoodBarber (enums lus dans l'OpenAPI,
# testées en réel : data/goodbarber/tests/live_design_*.json, ADR-077).
TRANSITION = {"slide": "horizontal", "cover": "cover"}
HOVER = {"none": "none", "zoom": "zoom", "dezoom": "dezoom", "fade": "opacity"}
HEADER_SCROLL = {"static": "", "hide": "hide", "shrink": "resizing"}
# Fiche « visuelle » (grande image en tête) par type de rubrique : (capacité, gabarit)
VISUAL_DETAIL = {
    "GBModuleTypeArticle": ("cap_article_page_change_template", "GBArticleDetailTemplateTypeToolBarUp"),
    "GBModuleTypeMaps": ("cap_maps_page_change_template", "GBMapsDetailTemplateTypeGrenadine"),
    "GBModuleTypeAgenda": ("cap_agenda_page_change_template", "GBEventContentTemplateTypeBanner"),
    "GBModuleTypeAbout": ("cap_about_list_change_template", "GBAboutListTemplateTypeBannerImageAndTitle"),
}
MAP_PINS = "cap_maps_list_update_design"
HERO_TEMPLATE = "cap_widget_article_widget_change_template"
HERO_SETTINGS = "cap_widget_article_widget_immersive_story_slide_condensed_update_design"
HERO_CAROUSEL = "GBWidgetContentTemplateTypeImmersiveStorySlideCondensed"
# registre GoodBarber : image_effect.type ∈ {"", "opacity", "gradient"} ("" = aucun effet)
HERO_IMAGE_EFFECT = {"none": "", "fade": "opacity", "gradient": "gradient"}
_FONT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 +\-]*$")
# Images publiables dans l'app : droits présumés ou établis (les statuts unknown / restricted sont exclus).
PUBLISHABLE_REUSE = {"licensed", "open_license", "permission_confirmed", "owned_by_entity_presumed"}
_NOT_COMPARED = ("palette.name", "palette.apply")
_SECRET_KEY = re.compile(r"password|secret|api_key|token|client_id", re.I)


def _luminance(hex_color: str) -> float:
    r, g, b = (int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _mix(a: str, b: str, ratio: float) -> str:
    """Couleur entre a (ratio 0) et b (ratio 1)."""
    ca = [int(a[i : i + 2], 16) for i in (1, 3, 5)]
    cb = [int(b[i : i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * ratio):02X}" for x, y in zip(ca, cb, strict=True))


def _contrast(a: str, b: str) -> float:
    """Rapport de contraste WCAG entre deux couleurs #RRGGBB."""

    def lum(c: str) -> float:
        channels = [int(c[i : i + 2], 16) / 255 for i in (1, 3, 5)]
        r, g, b = (x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in channels)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b

    high, low = sorted((lum(a), lum(b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def _accent(colors: dict[str, Any]) -> str:
    """ADR-082 — couleur d'accent du thème (main.color_1 : dates, liens, titres mis en avant) : la primaire
    si elle se lit sur le fond (contraste ≥ 3:1), sinon la couleur de texte (jaune sur blanc illisible)."""
    primary, background, text = colors["primary"], colors.get("background"), colors.get("text")
    readable = all(isinstance(c, str) and _HEX.match(c) for c in (primary, background, text))
    return text if readable and _contrast(primary, background) < 3 else primary


def _enabled_tab(colors: dict[str, Any]) -> str | None:
    """Onglet actif : couleur primaire, sauf si la barre est déjà de cette couleur (invisible) : texte."""
    bar = (colors.get("navbar_bg") or colors.get("background") or "").upper()
    primary = (colors.get("primary") or "").upper()
    if bar and bar == primary:
        return colors.get("navbar_text") or colors.get("text_on_primary") or colors.get("text")
    return colors.get("primary")


def _surface_scheme(colors: dict[str, Any]) -> list[tuple[str, str | None]]:
    """ADR-082 — couleurs de surface du thème accordées au fond de la marque : le template GoodBarber est
    sombre (cartes #2B2B2E, texte blanc) ; sur un fond clair, cartes claires et texte de la marque, sinon
    l'inverse. Clés de colors.create_palette relevées en réel (main.color_2…4, basic.color_1…2)."""
    background, text = colors.get("background"), colors.get("text")
    if not (
        isinstance(background, str) and _HEX.match(background) and isinstance(text, str) and _HEX.match(text)
    ):
        return []
    light = _luminance(background) > 0.5
    surface = _mix(background, "#000000" if light else "#FFFFFF", 0.04)
    border = _mix(background, "#000000" if light else "#FFFFFF", 0.11)
    return [
        ("main.color_2", text),  # titres et textes principaux
        ("main.color_3", _mix(text, background, 0.35)),  # textes secondaires
        ("main.color_4", surface),
        ("basic.color_1", border),
        ("basic.color_2", surface),
        ("list.separator_color", border),
        ("buttons.level2_text_color", colors.get("primary") if not light else text),
        ("buttons.level3_text_color", colors.get("primary") if not light else text),
    ]


def _readable_on(background: str, candidates: list[Any], minimum: float) -> str:
    """Première couleur de la marque lisible sur `background`, sinon noir ou blanc (le plus contrasté)."""
    for c in candidates:
        if isinstance(c, str) and _HEX.match(c) and _contrast(c, background) >= minimum:
            return c
    return max(("#111111", "#FFFFFF"), key=lambda c: _contrast(c, background))


def _sponsored(item: dict[str, Any], markers: list[str]) -> bool:
    """ADR-083 — contenu publicitaire (guide shopping, publi-rédactionnel…) : config/crawl.json."""
    links = " ".join(
        str(link.get("url") or link) if isinstance(link, dict) else str(link)
        for link in item.get("links") or []
    )
    text = " ".join(str(item.get(k) or "") for k in ("title", "summary", "body")) + " " + links
    lowered = text.lower()
    return any(m.lower() in lowered for m in markers)


def _guard_colors(colors: dict[str, Any], rules: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """ADR-083 — garde-fou couleurs avant la palette (config/design_rules.json `color_guard`) : fond d'app
    clair ou sombre, et chaque texte lisible sur son fond. Renvoie les couleurs corrigées et les corrections
    (affichées dans le plan, jamais silencieuses)."""
    c = dict(colors)
    notes: list[str] = []

    def ok(key: str) -> bool:
        return isinstance(c.get(key), str) and bool(_HEX.match(c[key]))

    if ok("background"):
        lum = _luminance(c["background"])
        if rules["background_dark_max"] < lum < rules["background_light_min"]:
            new = rules["light_fallback"] if lum >= 0.5 else rules["dark_fallback"]
            notes.append(f"fond {c['background'].upper()} → {new}")
            c["background"] = new
    text_min, ui_min = rules["text_min_contrast"], rules["ui_min_contrast"]
    pairs = (  # (texte, fond, minimum, couleurs de la marque essayées)
        ("text", "background", text_min, ["text", "secondary"]),
        ("text_on_primary", "primary", text_min, ["text_on_primary", "navbar_text", "text", "secondary"]),
        (
            "navbar_text",
            "navbar_bg" if ok("navbar_bg") else "primary",
            text_min,
            ["navbar_text", "text_on_primary", "text", "secondary"],
        ),
    )
    for fg, bg, minimum, candidates in pairs:
        if not ok(bg) or not ok(fg) or _contrast(c[fg], c[bg]) >= minimum:
            continue
        new = _readable_on(c[bg], [c.get(k) for k in candidates], minimum)
        notes.append(f"{fg} {c[fg].upper()} → {new.upper()} (illisible sur {c[bg].upper()})")
        c[fg] = new
    if ok("navbar_bg") and ok("text") and _contrast(c["text"], c["navbar_bg"]) < ui_min:
        c["navbar_inactive"] = _readable_on(c["navbar_bg"], [c.get("navbar_text")], ui_min)
    return c, notes


def _safe_name(text: str, limit: int) -> str:
    cleaned = re.sub(r"[@#<>]", "", " ".join(text.split())).strip()
    return cleaned[:limit].rstrip() or "App"


def same_value(a: Any, b: Any) -> bool:
    if isinstance(a, str) and isinstance(b, str):
        # GoodBarber relit le poids 400 d'une police sans suffixe (« Lato:400 » → « Lato »)
        return a.strip().casefold().removesuffix(":400") == b.strip().casefold().removesuffix(":400")
    return a == b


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


def markers(arguments: Any, kind: str = CATEGORY_MARKER) -> list[str]:
    """op_id référencés par les marqueurs `kind` des arguments."""
    if isinstance(arguments, dict):
        if set(arguments) == {kind}:
            return [arguments[kind]]
        return [op for v in arguments.values() for op in markers(v, kind)]
    if isinstance(arguments, list):
        return [op for v in arguments for op in markers(v, kind)]
    return []


def resolve_markers(
    arguments: dict[str, Any], categories: dict[str, int], sections: dict[str, int] | None = None
) -> dict[str, Any]:
    """Remplace {"$category_of": op_id} par l'id de catégorie réel et {"$section_of": op_id} par l'id
    distant de la rubrique (ou lève si inconnu)."""

    def walk(value: Any) -> Any:
        if isinstance(value, dict):
            if set(value) == {SECTION_MARKER}:
                op = value[SECTION_MARKER]
                if sections is None or op not in sections:
                    raise AppError(
                        ErrorCode.not_found,
                        f"Rubrique créée par {op} introuvable : contenu non écrit",
                        False,
                        "goodbarber",
                    )
                return int(sections[op])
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


def flatten_values(response: dict[str, Any]) -> dict[str, Any]:
    """Réponse `get_values` du Builder → {option: valeur}."""
    out = {}
    for key, entry in (response.get("values") or {}).items():
        out[key] = entry.get("value") if isinstance(entry, dict) else entry
    return out


@dataclass
class PendingElement:
    """Élément du blueprint que les règles n'ont pas pu mapper (proposé à l'agent sync_mapper)."""

    element: str
    kind: str
    values: dict[str, Any]
    reason: str


@dataclass
class SyncDraft:
    plan: dict[str, Any]
    pending: list[PendingElement]
    section_ops: dict[str, str]  # section_id du blueprint → op_id de création (catégories des contenus)
    remote_sections: list[dict[str, Any]]
    remote_values: dict[str, dict[str, Any]] | None
    blueprint: dict[str, Any]
    warnings: list[str] = field(default_factory=list)


class SyncPlanner:
    def __init__(self, registry: CapabilityRegistry) -> None:
        self.registry = registry

    def _make_op(
        self,
        order: int,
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
        sample = {d: SAMPLE_CATEGORY_ID for d in depends_on or []}
        dry = resolve_markers(arguments, sample, sample)
        errors = self.registry.validate_arguments(capability_id, dry)
        return {
            "op_id": new_id("op"),
            "order": order,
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

    def _op(self, ops: list[dict[str, Any]], *args: Any, **kwargs: Any) -> dict[str, Any]:
        op = self._make_op(len(ops) + 1, *args, **kwargs)
        ops.append(op)
        return op

    # -- 1. règles ------------------------------------------------------------------------------------------

    def build(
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
        remote_values: dict[str, dict[str, Any]] | None = None,
        assets: dict[str, dict[str, Any]] | None = None,
    ) -> SyncDraft:
        self._assets = assets or {}
        markers = (get_settings().config["crawl"].get("sponsored_markers") or {}).get("markers") or []
        dropped = sorted(cid for cid, item in contents.items() if _sponsored(item, markers))
        if dropped:  # ADR-083 : publicités non synchronisées (le content-package reste intact)
            contents = {cid: item for cid, item in contents.items() if cid not in dropped}
            blueprint = {
                **blueprint,
                "sections": [
                    {**s, "content_refs": [r for r in s.get("content_refs") or [] if r not in dropped]}
                    for s in blueprint["sections"]
                ],
            }
        self._contents = contents
        ops: list[dict[str, Any]] = []
        mappings: list[dict[str, Any]] = []
        checklist: list[dict[str, Any]] = []
        remote_id_map: dict[str, str] = {}
        pending: list[PendingElement] = []
        section_ops: dict[str, str] = {}
        components: dict[str, str] = {}  # rubrique du blueprint → type GoodBarber retenu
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
        colors, color_fixes = _guard_colors(
            blueprint["theme"]["colors"], get_settings().config["design_rules"]["color_guard"]
        )
        header_bg = colors.get("navbar_bg") or colors["primary"]
        header_text = colors.get("navbar_text") or colors.get("text_on_primary") or "#FFFFFF"
        palette = {"palette.name": _safe_name(name, 30), "palette.apply": True}
        on_primary = colors.get("text_on_primary") or "#FFFFFF"
        for key, value in (
            ("header.background_color", header_bg),
            ("header.title_color", header_text),
            ("main.color_1", _accent(colors)),
            # ADR-080 : fond, boutons et menu (clés testées en réel, live_design_*.json)
            ("app.background_color", colors.get("background")),
            ("buttons.level1_background_color", colors["primary"]),
            ("buttons.level1_text_color", on_primary),
            ("menu.background_color", colors.get("navbar_bg") or colors.get("background")),
            ("menu.enabled_color", _enabled_tab(colors)),
            ("menu.disabled_color", colors.get("navbar_inactive") or colors.get("text")),
            *_surface_scheme(colors),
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
            f"{palette.get('main.color_1')}"
            + (f" — corrigé pour la lisibilité : {', '.join(color_fixes)}" if color_fixes else ""),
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
        self._fonts(ops, mappings, checklist, project_id, blueprint["theme"].get("fonts") or {})
        self._navigation(ops, mappings, project_id, blueprint.get("navigation") or {})

        # 3. Rubriques et contenus
        remote_by_title = {(s.get("name") or "").strip().casefold(): s for s in remote_sections}
        for section in blueprint["sections"]:
            sid, st = section["section_id"], section["section_type"]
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
            entry = self.registry.support(st)
            effective, fallback = st, None
            if not self.registry.realizable(st):
                fallback = next(
                    (t for t in section.get("fallback_section_types") or [] if self.registry.realizable(t)),
                    None,
                )
                if fallback is None:
                    reason = entry.get("notes") or "Type non réalisable automatiquement"
                    mappings.append(
                        {
                            "blueprint_element": sid,
                            "mapping_status": "manual_required"
                            if entry["support"] == "manual_required"
                            else "unsupported",
                            "capability_refs": [],
                            "chosen_alternative": None,
                            "rationale": reason,
                            "decided_by": "rule",
                        }
                    )
                    checklist.append(
                        {
                            "task": f"Créer à la main la rubrique « {section['title']} »",
                            "reason": reason,
                            "blueprint_element": sid,
                            "done": False,
                            "estimated_minutes": 10,
                        }
                    )
                    pending.append(
                        PendingElement(
                            sid,
                            st,
                            {
                                "title": section["title"],
                                "purpose": section["purpose"],
                                "data_source": section["data_source"],
                                "contents": [
                                    {
                                        "title": contents[c]["title"],
                                        "summary": contents[c].get("summary"),
                                        "body": contents[c].get("body"),
                                    }
                                    for c in section["content_refs"]
                                    if c in contents
                                ],
                            },
                            f"support GoodBarber : {entry['support']} ; {reason}",
                        )
                    )
                    continue
                effective = fallback
            component = self.registry.component(effective)
            support = "approximate" if fallback else entry["support"]
            if (
                component == "GBModuleTypeContact"
                and section["content_refs"]
                and self.registry.realizable("about")
            ):
                # La page Contact GoodBarber n'a pas de contenu éditable par l'API : page À propos remplie
                # avec les coordonnées (texte + liens), testée en réel (ADR-075).
                component, support, fallback = self.registry.component("about"), "approximate", "about"
                effective = "about"
            title = section["title"]
            components[sid] = component
            existing = remote_by_title.get(title.strip().casefold())
            mappings.append(
                {
                    "blueprint_element": sid,
                    "mapping_status": support,
                    "capability_refs": [ADD_SECTION],
                    "chosen_alternative": fallback or (component if support == "approximate" else None),
                    "rationale": (
                        f"Type {st} non réalisable : fallback {fallback} du blueprint ({component})"
                        if fallback
                        else entry.get("notes") or ""
                    ),
                    "decided_by": "rule",
                }
            )
            if existing and existing.get("section_type") == component:
                remote_id_map[sid] = str(existing["id"])
                section_op = None
                checklist.append(
                    {
                        "task": f"Vérifier la rubrique existante « {title} »",
                        "reason": f"Rubrique déjà présente (id {existing['id']}) : non recréée",
                        "blueprint_element": sid,
                        "done": False,
                        "estimated_minutes": 1,
                    }
                )
            else:
                section_args: dict[str, Any] = {"type": component, "title": title, "published": True}
                link = self._link_target(section, contents) if component == "GBModuleTypeClickto" else None
                if link:
                    section_args["link.target"] = link
                elif component == "GBModuleTypeClickto":
                    checklist.append(
                        {
                            "task": f"Choisir la destination du lien « {title} »",
                            "reason": "aucune URL dans le blueprint ni dans les contenus de la rubrique",
                            "blueprint_element": sid,
                            "done": False,
                            "estimated_minutes": 2,
                        }
                    )
                section_op = self._op(
                    ops,
                    project_id,
                    ADD_SECTION,
                    section_args,
                    sid,
                    "add_section",
                    f"Rubrique « {title} » ({component}) créée et visible"
                    + (
                        f", lien vers {link.get('url') or link.get('phone') or link.get('email')}"
                        if link
                        else ""
                    ),
                )
                section_ops[sid] = section_op["op_id"]
            if not self.registry.content_automatable(effective):
                if section["content_refs"]:
                    checklist.append(
                        {
                            "task": f"Remplir la rubrique « {title} »",
                            "reason": f"contenus {component} non automatisés par l'API GoodBarber",
                            "blueprint_element": sid,
                            "done": False,
                            "estimated_minutes": 5,
                        }
                    )
                continue
            if section_op is None:
                if section["content_refs"]:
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
            self._section_contents(
                ops, checklist, project_id, section, CONTENT_KIND[component], section_op, contents
            )

        self._design(ops, mappings, checklist, project_id, blueprint, components, section_ops, remote_id_map)
        self._app_shell(ops, mappings, project_id, blueprint, section_ops, remote_id_map, remote_sections)

        plan = {
            "schema_version": schema_version("goodbarber-sync-plan"),
            "project_id": project_id,
            "version": version,
            "blueprint_ref": blueprint_ref,
            "capability_registry_ref": registry_ref,
            "status": "draft",
            "remote_state_snapshot_path": snapshot_path,
            "mappings": mappings,
            "operations": ops,
            "remote_id_map": remote_id_map,
            "manual_checklist": checklist,
            "diff": None,
            "rejected_proposals": [],
            "approval": None,
            "preview": None,
        }
        return SyncDraft(plan, pending, section_ops, remote_sections, remote_values, blueprint)

    # -- règles ADR-075 : polices, navigation, liens, images, contenus par type de rubrique ---------------

    def _fonts(
        self,
        ops: list[dict[str, Any]],
        mappings: list[dict[str, Any]],
        checklist: list[dict[str, Any]],
        project_id: str,
        fonts: dict[str, Any],
    ) -> None:
        heading, body = fonts.get("heading"), fonts.get("body") or fonts.get("heading")
        valid = [f for f in (heading, body) if isinstance(f, str) and _FONT.match(f.strip())]
        if not self.registry.executable(APPLY_FONTS) or not heading or len(valid) < 2:
            mappings.append(
                {
                    "blueprint_element": "theme.fonts",
                    "mapping_status": "manual_required",
                    "capability_refs": [],
                    "chosen_alternative": None,
                    "rationale": "polices absentes du blueprint ou capacité fonts.apply_palette indisponible",
                    "decided_by": "rule",
                }
            )
            if fonts:
                checklist.append(
                    {
                        "task": "Choisir les polices dans Design > Polices "
                        f"(titres : {heading}, texte : {body})",
                        "reason": "polices non applicables automatiquement",
                        "blueprint_element": "theme.fonts",
                        "done": False,
                        "estimated_minutes": 3,
                    }
                )
            return
        heading, body = heading.strip(), body.strip()
        args = {
            "main_title.font": f"{heading}:700",
            "heading_1.font": f"{heading}:700",
            "heading_2.font": f"{heading}:700",
            "heading_3.font": f"{heading}:600",
            "normal_text.font": f"{body}:400",
        }
        self._op(
            ops, project_id, APPLY_FONTS, args, "theme.fonts", "apply_fonts",
            f"Polices : titres {heading}, texte {body}",
        )  # fmt: skip
        mappings.append(
            {
                "blueprint_element": "theme.fonts",
                "mapping_status": "direct",
                "capability_refs": [APPLY_FONTS],
                "chosen_alternative": None,
                "rationale": "Palette de polices (Google Fonts) appliquée, testée en réel",
                "decided_by": "rule",
            }
        )

    def _navigation(
        self, ops: list[dict[str, Any]], mappings: list[dict[str, Any]], project_id: str, nav: dict[str, Any]
    ) -> None:
        mode = NAVIGATION.get(nav.get("pattern") or "")
        if mode is None or not self.registry.executable(NAVIGATION_MODE):
            return
        self._op(
            ops, project_id, NAVIGATION_MODE, {"mode": mode}, "navigation.pattern", "navigation_mode",
            f"Navigation : {nav['pattern']} ({mode})",
        )  # fmt: skip
        mappings.append(
            {
                "blueprint_element": "navigation.pattern",
                "mapping_status": "direct",
                "capability_refs": [NAVIGATION_MODE],
                "chosen_alternative": None,
                "rationale": "Mode de navigation GoodBarber équivalent (testé en réel) ; les rubriques "
                "créées s'ajoutent au menu dans l'ordre du blueprint",
                "decided_by": "rule",
            }
        )

    def _design(
        self,
        ops: list[dict[str, Any]],
        mappings: list[dict[str, Any]],
        checklist: list[dict[str, Any]],
        project_id: str,
        blueprint: dict[str, Any],
        components: dict[str, str],
        section_ops: dict[str, str],
        remote_id_map: dict[str, str],
    ) -> None:
        """Bloc `design` (ADR-077) : transitions, animations, formes, header, fiches visuelles, épingles de
        carte, carrousel d'accueil. Chaque réglage passe par une capacité testée en réel ; sinon checklist."""
        design = blueprint.get("design")
        if not design:
            return
        used: list[str] = []

        def app_op(cap: str, args: dict[str, Any], action: str, effect: str) -> None:
            if self.registry.executable(cap):
                self._op(ops, project_id, cap, args, "design", action, effect)
                used.append(cap)

        app_op(
            "cap_design_haptics_update_design",
            {
                "list_opening_effect": TRANSITION[design["page_transition"]],
                "appearance_effect.enabled": bool(design["appear_animation"]),
                "haptic_feedback.enabled": bool(design["haptic_feedback"]),
            },
            "transitions",
            f"Transition {design['page_transition']}, animation d'apparition "
            f"{'oui' if design['appear_animation'] else 'non'}, retour haptique "
            f"{'oui' if design['haptic_feedback'] else 'non'}",
        )
        app_op(
            "cap_design_spacing_update_design", {"density": design["density"]}, "density",
            f"Densité : {design['density']}",
        )  # fmt: skip
        app_op(
            "cap_design_thumbnails_update_design",
            {
                "thumbnails.shape": design["thumbnail_shape"],
                "pictures.hover_effect": HOVER[design["image_hover"]],
            },
            "thumbnails",
            f"Miniatures {design['thumbnail_shape']}, effet image {design['image_hover']}",
        )
        app_op(
            "cap_design_buttons_update_design", {"buttons.shape": design["button_shape"]}, "buttons",
            f"Boutons : {design['button_shape']}",
        )  # fmt: skip
        app_op(
            UPDATE_DESIGN,
            {
                "header.template": design["header_size"],
                "header.scroll_effect": HEADER_SCROLL[design["header_on_scroll"]],
                "title.alignment": design["title_alignment"],
            },
            "header",
            f"Header {design['header_size']}, au défilement : {design['header_on_scroll']}, titre "
            f"{design['title_alignment']}",
        )

        def target(sid: str) -> tuple[Any, list[str]] | None:
            if sid in section_ops:
                return {SECTION_MARKER: section_ops[sid]}, [section_ops[sid]]
            if sid in remote_id_map and remote_id_map[sid].isdigit():
                return int(remote_id_map[sid]), []
            return None

        def section_op(cap: str, sid: str, options: dict[str, Any], action: str, effect: str) -> bool:
            where = target(sid)
            if where is None or not self.registry.executable(cap):
                return False
            self._op(
                ops, project_id, cap, {TARGET_KEY: where[0], **options}, sid, action, effect,
                depends_on=where[1],
            )  # fmt: skip
            used.append(cap)
            return True

        primary = blueprint["theme"]["colors"].get("primary")
        for section in blueprint["sections"]:
            sid, component = section["section_id"], components.get(section["section_id"])
            if section.get("detail_style") == "visual" and component in VISUAL_DETAIL:
                cap, template = VISUAL_DETAIL[component]
                section_op(
                    cap, sid, {"template": template}, "detail_style",
                    f"Fiche visuelle (grande image) pour « {section['title']} »",
                )  # fmt: skip
            if component == "GBModuleTypeMaps":
                pins: dict[str, Any] = {
                    "pin.style": f"/assets/img/gbpreview/mask/map-pin{design['map_pin_style']}.png"
                }
                if isinstance(primary, str) and _HEX.match(primary):
                    pins["pin.color"] = primary.upper()
                section_op(
                    MAP_PINS, sid, pins, "map_pins",
                    f"Épingles de carte n°{design['map_pin_style']} pour « {section['title']} »",
                )  # fmt: skip

        hero = design.get("home_hero")
        highlights = (blueprint.get("home") or {}).get("highlight_section_refs") or []
        first = highlights[0] if highlights else None
        hero_sid = first if hero and hero["style"] == "carousel" else None
        self._layouts(blueprint, components, section_op, target, hero_sid, ops, project_id, used)
        if hero and first and hero["style"] == "carousel":
            where = target(first)
            title = next((s["title"] for s in blueprint["sections"] if s["section_id"] == first), first)
            if (
                components.get(first) == "GBModuleTypeArticle"
                and where is not None
                and self.registry.executable(HERO_TEMPLATE)
                and self.registry.executable(HERO_SETTINGS)
            ):
                block = {HOME_BLOCK_MARKER: where[0]}
                tpl = self._op(
                    ops, project_id, HERO_TEMPLATE, {TARGET_KEY: block, "template": HERO_CAROUSEL},
                    "home.hero", "hero_template", f"Accueil : « {title} » en carrousel immersif",
                    depends_on=where[1],
                )  # fmt: skip
                settings: dict[str, Any] = {
                    "fullscreen.enabled": bool(hero["fullscreen"]),
                    "image_effect.type": HERO_IMAGE_EFFECT[hero["image_effect"]],
                }
                if hero.get("autoplay_seconds"):
                    settings["auto_scroll.duration"] = str(hero["autoplay_seconds"])
                self._op(
                    ops, project_id, HERO_SETTINGS, {TARGET_KEY: block, **settings}, "home.hero",
                    "hero_settings",
                    f"Carrousel : défilement {hero.get('autoplay_seconds') or 'manuel'} s, plein écran "
                    f"{'oui' if hero['fullscreen'] else 'non'}, effet {hero['image_effect']}",
                    depends_on=[*where[1], tpl["op_id"]],
                )  # fmt: skip
                used += [HERO_TEMPLATE, HERO_SETTINGS]
            else:
                checklist.append(
                    {
                        "task": f"Accueil : passer le bloc « {title} » en carrousel (Design > Accueil)",
                        "reason": "carrousel automatisé seulement pour une rubrique d'articles du plan",
                        "blueprint_element": "design.home_hero",
                        "done": False,
                        "estimated_minutes": 3,
                    }
                )
        mappings.append(
            {
                "blueprint_element": "design",
                "mapping_status": "direct" if used else "manual_required",
                "capability_refs": list(dict.fromkeys(used)),
                "chosen_alternative": None,
                "rationale": (design.get("rationale") or "")[:200]
                + " — réglages GoodBarber testés en réel (ADR-077)",
                "decided_by": "rule",
            }
        )

    def _layouts(
        self,
        blueprint: dict[str, Any],
        components: dict[str, str],
        section_op: Any,
        target: Any,
        hero_sid: str | None,
        ops: list[dict[str, Any]],
        project_id: str,
        used: list[str],
    ) -> None:
        """ADR-082 — chaque rubrique a sa mise en page (liste, cartes, grille, une…) et son bloc d'accueil
        son gabarit, en évitant que deux rubriques voisines se ressemblent (config/design_rules.json)."""
        layouts = get_settings().config["design_rules"]["layouts"]
        last_list, last_widget = "", ""
        sliders, visual_blocks = 0, 0

        def pick(pool: list[str], last: str, index: int) -> str:
            choices = [t for t in pool if t != last] or pool
            return choices[index % len(choices)]

        for index, section in enumerate(blueprint["sections"]):
            sid, component = section["section_id"], components.get(section["section_id"])
            illustrated = [
                c
                for c in section.get("content_refs") or []
                if (self._contents.get(c) or {}).get("asset_refs")
            ]
            visual = section.get("detail_style") == "visual" or bool(section.get("asset_refs") or illustrated)
            if component == "GBModuleTypePhoto":
                section_op(
                    "cap_photo_list_change_template", sid, {"template": layouts["photo_list"]}, "list_layout",
                    f"Galerie « {section['title']} » en mosaïque",
                )  # fmt: skip
                continue
            if component != "GBModuleTypeArticle":
                continue
            lists = layouts["article_list"]
            pool = (
                lists.get(section.get("layout_hint") or "", lists["default"])
                if visual
                else lists["text_only"]
            )
            template = pick(pool, last_list, index)
            if section_op(
                "cap_article_list_change_template", sid, {"template": template}, "list_layout",
                f"Liste de « {section['title']} » : {template.removeprefix('GBArticleListTemplateType')}",
            ):  # fmt: skip
                last_list = template
            where = target(sid)
            if sid == hero_sid or where is None or not self.registry.executable(HERO_TEMPLATE):
                continue
            home = layouts["home_widgets"]
            if visual and sliders < home["max_sliders"] and visual_blocks == 1:  # un seul slider, en 2e bloc
                widget, sliders = home["sliders"][0], sliders + 1
            else:
                widget = pick(home["vertical_visual" if visual else "vertical_text"], last_widget, index)
            visual_blocks += 1 if visual else 0
            short = widget.removeprefix("GBWidgetContentTemplateType")
            block = {TARGET_KEY: {HOME_BLOCK_MARKER: where[0]}, "template": widget}
            self._op(
                ops, project_id, HERO_TEMPLATE, block,
                f"home.{sid}", "home_block_layout",
                f"Accueil : bloc « {section['title']} » en {short}",
                depends_on=where[1],
            )  # fmt: skip
            used.append(HERO_TEMPLATE)
            last_widget = widget

    def _app_shell(
        self,
        ops: list[dict[str, Any]],
        mappings: list[dict[str, Any]],
        project_id: str,
        blueprint: dict[str, Any],
        section_ops: dict[str, str],
        remote_id_map: dict[str, str],
        remote_sections: list[dict[str, Any]],
    ) -> None:
        """ADR-080 — ce qui se voit en premier, par le MCP (myapp_change, brouillon) : logo par URL, texte
        du header, bloc texte en tête de l'accueil (accroche, sous-titre, bouton), icônes des onglets."""
        if not self.registry.executable(MCP_CHANGE):
            return
        used: list[str] = []
        identity, home = blueprint["app_identity"], blueprint.get("home") or {}
        header = {"scope": "app", "part": "header"}
        remote_home = next((s for s in remote_sections if s.get("section_type") == "GBModuleTypeHome"), None)

        def where(sid: str) -> tuple[Any, list[str]] | None:
            if sid in section_ops:
                return {SECTION_MARKER: section_ops[sid]}, [section_ops[sid]]
            if (remote_id_map.get(sid) or "").isdigit():
                return int(remote_id_map[sid]), []
            section = next((s for s in blueprint["sections"] if s["section_id"] == sid), None)
            if section and section["section_type"] == "home" and remote_home:
                return int(remote_home["id"]), []
            return None

        def op(
            args: dict[str, Any], element: str, action: str, effect: str, deps: list[str] | None = None
        ) -> None:
            self._op(ops, project_id, MCP_CHANGE, args, element, action, effect, depends_on=deps or [])
            used.append(element)

        logo = self._images([identity["logo_asset_ref"]]) if identity.get("logo_asset_ref") else []
        if logo:
            op(
                {"target": header, "changes": [{"intent": "logo", "item": "logo", "value": logo[0][0]}]},
                "app_identity.logo", "logo", "Logo du site dans le header de l'app (hébergé par GoodBarber)",
            )  # fmt: skip
        if identity.get("short_description"):
            text = _safe_name(identity["short_description"], 60)
            op(
                {"target": header, "changes": [{"intent": "texts", "item": "description", "value": text}]},
                "app_identity.short_description", "header_description", f"Description du header : « {text} »",
            )  # fmt: skip
        if home.get("headline"):
            changes: list[dict[str, Any]] = [
                {"intent": "texts", "item": "title", "value": _safe_name(home["headline"], 60)}
            ]
            body = home.get("subheadline") or identity.get("short_description")
            if body:
                changes.append({"intent": "texts", "item": "description", "value": body[:300]})
            deps: list[str] = []
            cta = home.get("primary_cta")
            if cta:
                link: dict[str, Any] | None = None
                if re.match(r"^https?://", cta["target"]):
                    link = {"url": cta["target"]}
                elif (target := where(cta["target"])) is not None:
                    link, deps = {"page": target[0]}, target[1]
                if link:
                    changes += [
                        {"intent": "visibility", "item": "button", "value": True},
                        {"intent": "texts", "item": "button", "value": _safe_name(cta["label"], 22)},
                        {"intent": "link", "item": "button.link", "value": link},
                    ]
            has_button = any(c["item"] == "button.link" for c in changes)
            if not has_button:  # ADR-082 : jamais de bouton vide
                changes.append({"intent": "visibility", "item": "button", "value": False})
            op(
                {TARGET_KEY: {HOME_TEXT_MARKER: True}, "target": {"scope": "home_block", "item": "home_text"},
                 "changes": changes},
                "home.headline", "home_text",
                f"Accueil : bloc d'accroche « {changes[0]['value']} » en première position"
                + (f", bouton « {cta['label']} »" if cta and has_button else ""),
                deps,
            )  # fmt: skip
        if (blueprint["theme"].get("colors") or {}).get("background"):
            # ADR-082 : l'image de fond du template (sombre) masque la couleur de fond de la marque
            op(
                {"target": {"scope": "app", "part": "background"},
                 "changes": [{"intent": "images", "item": "background", "value": None}]},
                "theme.background", "background_image", "Fond : couleur de la marque, sans image",
            )  # fmt: skip
        titles = {s["section_id"]: s["title"] for s in blueprint["sections"]}
        for item in (blueprint.get("navigation") or {}).get("items") or []:
            target = where(item["section_ref"])
            if target is None:
                continue
            tab: list[dict[str, Any]] = []
            if item.get("icon_keyword"):
                tab.append({"intent": "icons", "item": "item", "value": item["icon_keyword"]})
            label = _safe_name(item.get("label") or "", 32)
            if label and len(label) < len(titles.get(item["section_ref"], "")):  # libellé court (ADR-082)
                tab.append({"intent": "texts", "item": "item.title", "value": label})
            if not tab:
                continue
            op(
                {TARGET_KEY: {MENU_ITEM_MARKER: target[0]},
                 "target": {"scope": "menu_item", "item": "menu_item"}, "changes": tab},
                f"navigation.{item['section_ref']}", "tab",
                f"Onglet « {item['label']} »"
                + (f", icône « {item['icon_keyword']} »" if item.get("icon_keyword") else ""),
                target[1],
            )  # fmt: skip
        if (blueprint.get("navigation") or {}).get("pattern") in ("tab_bar", "tab_bar_with_more"):
            # ADR-082 : la recherche du template occupe un onglet ; elle passe dans « Plus »
            op(
                {TARGET_KEY: {SEARCH_TAB_MARKER: True}, "target": {"scope": "menu_item", "item": "search"},
                 "changes": [{"intent": "order", "value": {"position": 99}}]},
                "navigation.search", "search_tab", "Recherche déplacée dans le menu « Plus »",
            )  # fmt: skip
        if used:
            mappings.append(
                {
                    "blueprint_element": "app_identity.logo" if "app_identity.logo" in used else used[0],
                    "mapping_status": "direct",
                    "capability_refs": [MCP_CHANGE],
                    "chosen_alternative": None,
                    "rationale": "Logo, header, accroche et icônes d'onglets par le MCP (myapp_change, "
                    "testé en réel, ADR-080)",
                    "decided_by": "rule",
                }
            )

    @staticmethod
    def _link_target(section: dict[str, Any], contents: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
        url = (section.get("data_source") or {}).get("url")
        items = [contents[c] for c in section["content_refs"] if c in contents]
        if not url:
            url = next((u for item in items for u in item.get("links") or []), None)
        if not url:
            url = next(
                (
                    p["value"]
                    for item in items
                    for p in item.get("contact_points") or []
                    if p["kind"] not in ("phone", "email") and str(p["value"]).startswith("http")
                ),
                None,
            )
        if url and str(url).startswith(("http://", "https://")):
            return {"type": "GBLinkTypeURL", "url": str(url)[:2048]}
        for item in items:
            for point in item.get("contact_points") or []:
                if point["kind"] == "phone":
                    return {"type": "GBLinkTypeActionCallUs", "phone": str(point["value"])[:30]}
                if point["kind"] == "email":
                    return {"type": "GBLinkTypeActionMail", "email": str(point["value"])[:254]}
        return None

    def _images(self, refs: list[str]) -> list[tuple[str, str | None]]:
        """(URL publique, texte alternatif) des assets réutilisables, dans l'ordre, sans doublon ni SVG."""
        out: list[tuple[str, str | None]] = []
        for ref in refs:
            asset = self._assets.get(ref)
            if not asset or asset.get("reuse_status") not in PUBLISHABLE_REUSE:
                continue
            url = asset.get("source_url") or ""
            meta = asset.get("detected_metadata") or {}
            if not url.startswith("https://") or meta.get("is_vector") or url.lower().endswith(".svg"):
                continue
            if url not in [u for u, _ in out]:
                alt = (asset.get("detection_context") or {}).get("alt")
                out.append((url, alt[:500] if isinstance(alt, str) and alt.strip() else None))
        return out

    @staticmethod
    def _photo(url: str, alt: str | None, thumbnail: bool = False) -> dict[str, Any]:
        block: dict[str, Any] = {"kind": "photo", "image": url}
        if alt:
            block["alt_text"] = alt
        if thumbnail:
            block["is_thumbnail"] = True
        return block

    @staticmethod
    def _body(item: dict[str, Any]) -> str:
        body = markdown_to_html(item.get("body")) or (
            f"<p>{html.escape(item['summary'])}</p>" if item.get("summary") else ""
        )
        points = [
            f"<li>{html.escape(p.get('label') or p['kind'])} : {html.escape(str(p['value']))}</li>"
            for p in item.get("contact_points") or []
        ]
        return body + (f"<ul>{''.join(points)}</ul>" if points else "")

    def _section_contents(
        self,
        ops: list[dict[str, Any]],
        checklist: list[dict[str, Any]],
        project_id: str,
        section: dict[str, Any],
        kind: str,
        section_op: dict[str, Any],
        contents: dict[str, dict[str, Any]],
    ) -> None:
        sid, title, op_id = section["section_id"], section["title"], section_op["op_id"]
        items = [(ref, contents[ref]) for ref in section["content_refs"] if ref in contents]
        section_images = self._images(section.get("asset_refs") or [])

        def manual(item: dict[str, Any], why: str) -> None:
            checklist.append(
                {
                    "task": f"Ajouter « {item['title'][:80]} » dans « {title} »",
                    "reason": why,
                    "blueprint_element": sid,
                    "done": False,
                    "estimated_minutes": 3,
                }
            )

        if kind == "photo":
            images = section_images + [
                img for _, item in items for img in self._images(item.get("asset_refs") or [])
            ]
            photos = [
                {"image": url, "title": (alt or f"{title} {n}")[:120]}
                for n, (url, alt) in enumerate(dict(images).items(), start=1)
            ][:10]
            if not photos:
                checklist.append(
                    {
                        "task": f"Ajouter des photos dans la galerie « {title} »",
                        "reason": "aucune image réutilisable (droits présumés ou établis)",
                        "blueprint_element": sid,
                        "done": False,
                        "estimated_minutes": 5,
                    }
                )
                return
            self._op(
                ops, project_id, CONTENT_ADD,
                {"type": "photo", "section_id": {SECTION_MARKER: op_id}, "photos": photos},
                f"{sid}:gallery", "content_add", f"{len(photos)} photo(s) dans la galerie « {title} »",
                depends_on=[op_id],
            )  # fmt: skip
            return
        if kind == "page":
            text = "".join(
                (f"<h2>{html.escape(item['title'])}</h2>" if len(items) > 1 else "") + self._body(item)
                for _, item in items
            )
            images = section_images + [
                img for _, item in items for img in self._images(item.get("asset_refs") or [])
            ]
            blocks = ([self._photo(*images[0])] if images else []) + (
                [{"kind": "text", "text": text}] if text else []
            )
            if not blocks:
                return
            self._op(
                ops, project_id, CONTENT_ADD,
                {"type": "page", "content_id": {SECTION_MARKER: op_id}, "blocks": blocks},
                f"{sid}:page", "content_add", f"Page « {title} » remplie ({len(blocks)} bloc(s))",
                depends_on=[op_id],
            )  # fmt: skip
            return
        for n, (ref, item) in enumerate(items):
            args: dict[str, Any] = {
                "type": kind,
                "title": item["title"][:250],
                "category_ids": [{CATEGORY_MARKER: op_id}],
                "status": "published",
            }
            if item.get("summary"):
                args["summary"] = item["summary"]
            if kind == "event":
                event = item.get("event") or {}
                if not event.get("start"):
                    manual(item, "événement sans date de début : non créé automatiquement")
                    continue
                args["starts_at"] = event["start"]
                if event.get("end"):
                    args["ends_at"] = event["end"]
                else:
                    args.update({"ends_at": event["start"], "all_day": True})
                if event.get("all_day"):
                    args["all_day"] = True
                if event.get("registration_url"):
                    args["event_url"] = event["registration_url"]
            if kind == "map":
                place = item.get("place") or {}
                geo, address = place.get("geo"), place.get("address") or {}
                if not geo:
                    manual(item, "lieu sans coordonnées prouvées : jamais inventées (ajout manuel)")
                    continue
                args["latitude"], args["longitude"] = geo["lat"], geo["lon"]
                formatted = address.get("formatted") or ", ".join(
                    v for v in (address.get(k) for k in ("street", "postal_code", "city")) if v
                )
                if formatted:
                    args["address"] = formatted
                for point in item.get("contact_points") or []:
                    if point["kind"] in ("phone", "email") and point["kind"] not in args:
                        args[point["kind"]] = str(point["value"])
                    if point["kind"] == "website" and "website" not in args:
                        args["website"] = str(point["value"])
            images = self._images(item.get("asset_refs") or [])
            if not images and section_images:
                images = [section_images[n % len(section_images)]]
            blocks = [self._photo(*images[0], thumbnail=True)] if images else []
            body = self._body(item)
            if body:
                blocks.append({"kind": "text", "text": body})
            blocks += [self._photo(*img) for img in images[1:4]]
            if blocks:
                args["blocks"] = blocks[:10]
            label = {"article": "Article", "event": "Événement", "map": "Lieu"}[kind]
            self._op(
                ops, project_id, CONTENT_ADD, args, f"{sid}:{ref}", "content_add",
                f"{label} « {item['title'][:60]} » publié dans « {title} »"
                + (f" ({len(images)} image(s))" if images else ""),
                depends_on=[op_id],
            )  # fmt: skip

    # -- 2. propositions de l'agent sync_mapper -------------------------------------------------------------

    def merge_agent(self, draft: SyncDraft, data: dict[str, Any]) -> SyncDraft:
        """Intègre la sortie `llm-sync-mapping` après vérification ; rien n'est corrigé en silence."""
        plan = draft.plan
        project_id = plan["project_id"]
        pending = {p.element: p for p in draft.pending}
        rejected: list[dict[str, Any]] = plan["rejected_proposals"]
        ops: list[dict[str, Any]] = plan["operations"]
        by_order: dict[int, str] = {}
        accepted: dict[str, list[str]] = {}
        remote = {
            ((s.get("name") or "").strip().casefold(), s.get("section_type")): s
            for s in draft.remote_sections
        }

        def reject(raw: dict[str, Any], reason: str) -> None:
            rejected.append(
                {
                    "target_element": str(raw.get("target_element") or "?")[:200],
                    "capability_id": raw.get("capability_id"),
                    "reason": reason,
                }
            )

        for raw in sorted(data.get("operations") or [], key=lambda o: o.get("order", 0)):
            target, cap_id = raw["target_element"], raw["capability_id"]
            base = target.split(":", 1)[0]
            if base not in pending:
                reject(raw, "élément non soumis à l'agent (déjà mappé par les règles ou inconnu)")
                continue
            if not self.registry.has(cap_id):
                reject(raw, "capacité absente du registre")
                continue
            if not self.registry.allowed(cap_id):
                reject(raw, "capacité non autorisée en sync (jamais de suppression ni de publication)")
                continue
            if not self.registry.executable(cap_id):
                reject(raw, "capacité non relisible par l'exécuteur : écriture non vérifiable")
                continue
            try:
                args = json.loads(raw["arguments_json"])
            except (json.JSONDecodeError, TypeError):
                reject(raw, "arguments_json n'est pas du JSON valide")
                continue
            if not isinstance(args, dict):
                reject(raw, "arguments_json n'est pas un objet JSON")
                continue
            if any(_SECRET_KEY.search(k) for k in args):
                reject(raw, "argument d'identifiants ou de secret interdit")
                continue
            depends = []
            missing = [o for o in raw.get("depends_on_orders") or [] if o not in by_order]
            if missing:
                reject(raw, f"dépendance(s) absente(s) ou rejetée(s) : ordre(s) {missing}")
                continue
            depends = [by_order[o] for o in raw.get("depends_on_orders") or []]
            if cap_id == CONTENT_ADD:
                problem = self._check_content(args, draft.section_ops)
                if problem:
                    reject(raw, problem)
                    continue
                marker_op = draft.section_ops[args["category_ids"][0][CATEGORY_MARKER]]
                args = {**args, "category_ids": [{CATEGORY_MARKER: marker_op}]}
                depends = list(dict.fromkeys([*depends, marker_op]))
            if cap_id == ADD_SECTION:
                existing = remote.get((str(args.get("title") or "").strip().casefold(), args.get("type")))
                if existing is not None:
                    plan["remote_id_map"][base] = str(existing["id"])
                    reject(raw, f"rubrique déjà présente dans GoodBarber (id {existing['id']}) : non recréée")
                    continue
            digest = hashlib.sha1(json.dumps(args, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[
                :10
            ]
            op = self._make_op(
                len(ops) + 1,
                project_id,
                cap_id,
                args,
                target,
                f"agent_{cap_id.removeprefix('cap_')}_{digest}",
                str(raw.get("expected_effect") or "")[:300] or "Effet attendu non précisé",
                depends_on=depends,
            )
            if not op["arguments_valid"]:
                reject(raw, f"arguments invalides pour l'input_schema : {op['result']['error_message']}")
                continue
            ops.append(op)
            by_order[raw["order"]] = op["op_id"]
            accepted.setdefault(base, []).append(op["op_id"])
            if cap_id == ADD_SECTION and base == target:
                draft.section_ops[base] = op["op_id"]

        # Mappings : ceux de l'agent remplacent le repli manuel des éléments en attente
        agent_mappings = {
            m["blueprint_element"]: m for m in data.get("mappings") or [] if m["blueprint_element"] in pending
        }
        for element in pending:
            m = agent_mappings.get(element)
            if m is None:
                continue
            refs = [c for c in m["capability_ids"] if self.registry.has(c)]
            status = m["mapping_status"]
            rationale = m["rationale"] or "—"
            if status in ("direct", "approximate") and not accepted.get(element):
                status = "manual_required"
                rationale += " (opérations proposées rejetées par le service : action manuelle)"
            plan["mappings"] = [x for x in plan["mappings"] if x["blueprint_element"] != element] + [
                {
                    "blueprint_element": element,
                    "mapping_status": status,
                    "capability_refs": refs,
                    "chosen_alternative": m["chosen_alternative"],
                    "rationale": rationale[:500],
                    "decided_by": "agent",
                }
            ]
            if accepted.get(element):  # réalisé par l'agent : la tâche « créer à la main » disparaît
                plan["manual_checklist"] = [
                    c
                    for c in plan["manual_checklist"]
                    if not (c["blueprint_element"] == element and c["task"].startswith("Créer à la main"))
                ]
        known_tasks = {(c["blueprint_element"], c["task"].casefold()) for c in plan["manual_checklist"]}
        for item in data.get("manual_checklist") or []:
            element = item["blueprint_element"]
            if element is not None and element.split(":", 1)[0] not in pending:
                continue
            key = (element, item["task"].casefold())
            if key in known_tasks:
                continue
            known_tasks.add(key)
            plan["manual_checklist"].append(
                {
                    "task": item["task"][:300],
                    "reason": f"sync_mapper : {item['reason']}"[:500],
                    "blueprint_element": element,
                    "done": False,
                    "estimated_minutes": None,
                }
            )
        draft.warnings.append(
            f"sync_mapper : {sum(len(v) for v in accepted.values())} opération(s) acceptée(s), "
            f"{len(rejected)} rejetée(s)"
        )
        return draft

    def _check_content(self, args: dict[str, Any], section_ops: dict[str, str]) -> str | None:
        if args.get("type") != "article":
            return "content_add : seuls les articles sont relus par l'exécuteur"
        if args.get("status") != "draft":
            return "content_add : publication interdite à l'agent (status « draft » obligatoire)"
        if "content_id" in args:
            return "content_add : modification d'un contenu existant non autorisée"
        cats = args.get("category_ids")
        if not (
            isinstance(cats, list)
            and len(cats) == 1
            and isinstance(cats[0], dict)
            and set(cats[0]) == {CATEGORY_MARKER}
        ):
            return (
                'content_add : category_ids doit être [{"$category_of": "<section_id>"}] '
                "(aucun identifiant GoodBarber produit par le LLM)"
            )
        if cats[0][CATEGORY_MARKER] not in section_ops:
            return "content_add : la rubrique désignée n'est pas créée par ce plan"
        return None

    # -- 3. diff et finalisation ----------------------------------------------------------------------------

    def finalize(self, draft: SyncDraft) -> dict[str, Any]:
        plan = draft.plan
        plan["diff"] = self.diff(plan, draft.blueprint, draft.remote_values)
        invalid = [op for op in plan["operations"] if not op["arguments_valid"]]
        plan["status"] = "dry_run_failed" if invalid else "awaiting_approval"
        errors = validate("goodbarber-sync-plan", plan)
        if errors:
            raise AppError(
                ErrorCode.schema_validation, "goodbarber-sync-plan invalide : " + " ; ".join(errors[:5])
            )
        return plan

    def diff(
        self,
        plan: dict[str, Any],
        blueprint: dict[str, Any],
        remote_values: dict[str, dict[str, Any]] | None,
    ) -> dict[str, Any]:
        entries: list[dict[str, Any]] = []
        titles = {s["section_id"]: s["title"] for s in blueprint["sections"]}
        for op in sorted(plan["operations"], key=lambda o: o["order"]):
            cap, args = op["capability_ref"], op["arguments"]
            if cap in VALUES_FUNCTION:
                keys = [k for k in args if k not in _NOT_COMPARED]
                after = ", ".join(f"{k} = {args[k]}" for k in keys)
                current = (remote_values or {}).get(VALUES_FUNCTION[cap])
                if current is None:
                    change, before = "update", None
                else:
                    before = ", ".join(f"{k} = {current.get(k, '—')}" for k in keys)
                    unchanged = keys and all(same_value(current.get(k), args[k]) for k in keys)
                    change = "unchanged" if unchanged else "update"
                entries.append(
                    {
                        "blueprint_element": op["target_element"],
                        "change": change,
                        "label": op["expected_effect"],
                        "before": before,
                        "after": after,
                        "op_refs": [op["op_id"]],
                    }
                )
            elif cap in SECTION_DESIGN:
                entries.append(
                    {
                        "blueprint_element": op["target_element"],
                        "change": "update",
                        "label": op["expected_effect"],
                        "before": None,
                        "after": ", ".join(f"{k} = {v}" for k, v in args.items() if k != TARGET_KEY),
                        "op_refs": [op["op_id"]],
                    }
                )
            else:
                entries.append(
                    {
                        "blueprint_element": op["target_element"],
                        "change": "create",
                        "label": op["expected_effect"],
                        "before": None,
                        "after": args.get("title") if isinstance(args.get("title"), str) else None,
                        "op_refs": [op["op_id"]],
                    }
                )
        for element, remote_id in plan["remote_id_map"].items():
            entries.append(
                {
                    "blueprint_element": element,
                    "change": "unchanged",
                    "label": f"Rubrique « {titles.get(element, element)} » déjà présente (id {remote_id}) : "
                    "non recréée",
                    "before": None,
                    "after": None,
                    "op_refs": [],
                }
            )
        for item in plan["manual_checklist"]:
            entries.append(
                {
                    "blueprint_element": item["blueprint_element"],
                    "change": "manual",
                    "label": item["task"],
                    "before": None,
                    "after": None,
                    "op_refs": [],
                }
            )
        summary = {
            k: sum(e["change"] == k for e in entries) for k in ("create", "update", "unchanged", "manual")
        }
        return {"summary": summary, "entries": entries}

    def plan(self, **kwargs: Any) -> dict[str, Any]:
        """Règles seules (sans agent) : build + diff + validation."""
        return self.finalize(self.build(**kwargs))
