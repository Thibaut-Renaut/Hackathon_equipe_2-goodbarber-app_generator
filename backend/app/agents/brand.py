"""Agent brand : attribue des RÔLES aux valeurs mesurées par P07 et propose le thème mobile, puis le service
vérifie tout et produit l'artefact `brand-design`.

Entrées (déjà mesurées, jamais par le LLM) : design tokens du ComputedStyleSampler, inventaire médias et
classement des logos (AssetInventoryService / LogoRanker), captures d'écran (vision).

Contrôles du service (docs/AGENT_OUTPUT_CONTRACTS.md, ligne « brand ») :
- asset_ids existants dans l'inventaire ;
- couleurs `observed` présentes dans les mesures et rattachées à un token de même valeur ;
- `adapted` / `generated_proposal` : raison obligatoire (et token de base pour `adapted`) ;
- polices `observed` réellement mesurées ; preuves = ids connus (tokens, documents, assets) ;
- contrastes WCAG calculés par le service (jamais par le LLM).
Violation ⇒ UNE réparation (erreurs renvoyées au modèle) si le budget d'appels vision le permet ; ce qui reste
invalide est écarté et remplacé par la valeur déterministe, chaque correction étant tracée. Si l'agent échoue
(budget, policy, sortie invalide…), la charte est produite sans IA à partir des seules mesures.

Le contenu web (alt, URL, noms de police, captures) n'entre que par des variables `untrusted()`.
"""

from __future__ import annotations

import copy
import json
import re
from dataclasses import dataclass, field
from typing import Any

from app.agents.base import AgentRun, load_prompt, render, run_agent, untrusted
from app.contracts.schema_registry import validate
from app.core.config import Settings, get_settings
from app.core.errors import AppError, ErrorCode
from app.providers.base import ProviderCallContext
from app.providers.llm import LLMClient
from app.services.assets import AssetInventoryResult
from app.services.color import contrast_check, from_hex
from app.services.style_sampler import DesignTokensResult, StyleSample

ROLE = "brand"
SCHEMA_VERSION = "2.0.0"
THEME_COLORS = (
    "primary",
    "secondary",
    "accent",
    "background",
    "surface",
    "text",
    "text_on_primary",
    "navbar_bg",
    "navbar_text",
)
REQUIRED_THEME_COLORS = ("primary", "background", "text")
_HEX6 = re.compile(r"^#[0-9a-fA-F]{6}$")
_VAR = re.compile(r"\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}")
# rôles mesurés utilisables, dans l'ordre, quand le thème doit être complété sans l'agent
_FALLBACK_ROLES = {
    "primary": ("primary", "button_bg", "header_bg", "link"),
    "background": ("background",),
    "text": ("text",),
    "surface": ("surface",),
    "navbar_bg": ("header_bg",),
    "navbar_text": ("header_text",),
}


@dataclass
class BrandInputs:
    project_id: str
    entity_name: str
    organization_type: str | None
    sample: StyleSample
    tokens: DesignTokensResult
    assets: AssetInventoryResult


@dataclass
class BrandResult:
    brand_design: dict[str, Any]  # artefact brand-design valide
    run: AgentRun | None  # None si l'agent n'a pas été appelé ou a échoué
    corrections: list[str] = field(default_factory=list)  # sorties de l'agent écartées par le service
    errors: list[dict[str, Any]] = field(default_factory=list)  # agent-result.errors[] (repli sans IA)

    @property
    def fallback_used(self) -> bool:
        return self.run is None


class _Known:
    """Ce qui existe réellement (mesures, documents, assets) : seule base acceptée pour l'agent."""

    def __init__(self, inputs: BrandInputs) -> None:
        tokens = inputs.tokens.design_tokens
        self.color_tokens: dict[str, dict[str, Any]] = {t["token"]: t for t in tokens.get("colors", [])}
        self.colors: dict[str, list[str]] = {}
        for name, token in self.color_tokens.items():
            self.colors.setdefault(token["value"].lower(), []).append(name)
        self.token_names = set(self.color_tokens) | {
            t["token"]
            for group in ("spacing", "radii", "shadows", "breakpoints")
            for t in tokens.get(group, [])
        }
        self.families: dict[str, str] = {}
        for typo in tokens.get("typography", []):
            for family in [typo["font_family"], *typo.get("fallbacks", [])]:
                self.families.setdefault(family.lower(), family)
        for measure in inputs.sample.measures:
            for font in measure.loaded_fonts:
                self.families.setdefault(font["family"].lower(), font["family"])
        self.docs = {m.document_id for m in inputs.sample.measures} | {
            ref
            for group in tokens.values()
            if isinstance(group, list)
            for t in group
            for ref in t.get("source_refs", [])
        }
        self.assets: dict[str, dict[str, Any]] = {a["asset_id"]: a for a in inputs.assets.inventory["assets"]}

    def ref_ok(self, ref: str, *, tokens: bool = True) -> bool:
        return ref in self.docs or ref in self.assets or (tokens and ref in self.token_names)

    def color_ok(self, theme_color: dict[str, Any] | None) -> str | None:
        """Motif d'invalidité d'une couleur du thème, ou None si elle est acceptable."""
        if theme_color is None:
            return None
        value, origin = theme_color["value"], theme_color["origin"]
        based_on, reason = theme_color.get("based_on_token"), (theme_color.get("reason") or "").strip()
        if not _HEX6.match(value):
            return f"valeur {value!r} non hexadécimale (#RRGGBB attendu)"
        if origin == "observed":
            if value.lower() not in self.colors:
                return f"{value} marquée observed mais absente des mesures"
            if based_on not in self.colors[value.lower()]:
                return f"based_on_token {based_on!r} ne désigne pas un token mesuré de valeur {value}"
        elif origin == "adapted":
            if based_on not in self.color_tokens:
                return f"adapted sans token de base mesuré (based_on_token={based_on!r})"
            if not reason:
                return "adapted sans raison"
        elif not reason:
            return "generated_proposal sans raison"
        return None

    def font_ok(self, theme_font: dict[str, Any]) -> str | None:
        if theme_font["origin"] == "observed" and theme_font["family"].lower() not in self.families:
            return f"police {theme_font['family']!r} marquée observed mais non mesurée"
        if theme_font["origin"] != "observed" and not (theme_font.get("reason") or "").strip():
            return f"police {theme_font['family']!r} {theme_font['origin']} sans raison"
        return None


class BrandAgent:
    def __init__(
        self, llm: LLMClient | None, *, settings: Settings | None = None, profile: str = "demo"
    ) -> None:
        """`llm=None` : charte produite sans IA, à partir des seules mesures (aucun appel, aucun coût)."""
        self.llm = llm
        self.settings = settings or get_settings()
        self.cfg: dict[str, Any] = self.settings.config["brand"]["agent"]
        self.vision_calls_max: int = self.settings.config["limits"]["profiles"][profile]["assets"][
            "vision_calls_max"
        ]

    # --- entrée de l'agent ---------------------------------------------------------------------------

    def _screenshots(self, sample: StyleSample) -> list[tuple[str, str]]:
        """(chemin, légende) : écran visible des premières pages, mobile d'abord."""
        shots: list[tuple[str, str]] = []
        for viewport in ("mobile", "desktop"):
            for measure in sample.measures:
                if measure.viewport != viewport:
                    continue
                fold = next((p for p in measure.screenshot_paths if "_fold" in p), None)
                fold = fold or (measure.screenshot_paths[0] if measure.screenshot_paths else None)
                if fold:
                    shots.append((fold, f"page {measure.document_id}, vue {viewport}, écran visible"))
                break
        return shots[: self.cfg["max_screenshots"]]

    @staticmethod
    def _asset_line(asset: dict[str, Any], extra: str = "") -> str:
        meta, ctx = asset["detected_metadata"], asset.get("detection_context", {})
        size = f"{meta.get('width')}x{meta.get('height')}" if meta.get("width") else "?"
        transparency = {True: "oui", False: "non", None: "?"}[meta.get("has_transparency")]
        vector = " vectoriel" if meta.get("is_vector") else ""
        return (
            f"{asset['asset_id']} | {asset['asset_type']}{vector} | {ctx.get('html_location', '?')} | {size}"
            f" | transparence {transparency} | alt={ctx.get('alt') or ''} | {asset['source_url']}{extra}"
        )

    def _variables(self, inputs: BrandInputs, screenshots: list[tuple[str, str]]) -> dict[str, Any]:
        tokens = inputs.tokens.design_tokens
        lines = [
            f"{t['token']} | couleur, rôle candidat {t.get('role', 'unknown')} | {t['value']}"
            f" | {', '.join(t.get('observed_on', []))} | {t.get('occurrences')}"
            for t in tokens.get("colors", [])
        ]
        lines += [
            f"typo.{t['role']} | police {t['role']} ({t.get('font_source', 'unknown')}) | {t['font_family']}"
            f" | taille {t.get('size')}, graisse {t.get('weight')}, casse {t.get('text_transform')}"
            for t in tokens.get("typography", [])
        ]
        lines += [
            f"{t['token']} | {group} | {t['value']}"
            for group in ("radii", "shadows", "spacing")
            for t in tokens.get(group, [])
        ]
        lines.append(f"corner_style mesuré : {inputs.tokens.corner_style}")

        by_id = {a["asset_id"]: a for a in inputs.assets.inventory["assets"]}
        candidate_lines = [
            self._asset_line(by_id[c.asset_id], f" | score {c.score} ({', '.join(c.reasons)})")
            for c in inputs.assets.logo_candidates[: self.cfg["logo_candidates_max"]]
        ]
        listed = {c.asset_id for c in inputs.assets.logo_candidates}
        for ref in (inputs.assets.favicon_ref, inputs.assets.app_icon_candidate_ref):
            if ref and ref not in listed:
                candidate_lines.append(self._asset_line(by_id[ref]))
                listed.add(ref)
        notable = sorted(
            (
                a
                for a in by_id.values()
                if a["asset_type"] in ("photo", "background", "illustration")
                and a["download_status"] == "downloaded"
            ),
            key=lambda a: (
                -((a["detected_metadata"].get("width") or 0) * (a["detected_metadata"].get("height") or 0))
            ),
        )[: self.cfg["notable_assets_max"]]
        families = sorted({f["family"] for m in inputs.sample.measures for f in m.loaded_fonts})
        pages = sorted({(m.document_id, m.final_url) for m in inputs.sample.measures})
        return {
            "entity_name": inputs.entity_name,
            "organization_type": inputs.organization_type or "non précisé",
            "measured_pages": untrusted("pages mesurées", "\n".join(f"{d} | {u}" for d, u in pages)),
            "style_tokens": untrusted("mesures navigateur", "\n".join(lines)),
            "loaded_fonts": untrusted("polices chargées", ", ".join(families) or "aucune police web chargée"),
            "logo_candidates": untrusted("inventaire médias", "\n".join(candidate_lines) or "aucun candidat"),
            "notable_assets": untrusted("inventaire médias", "\n".join(self._asset_line(a) for a in notable))
            if notable
            else "aucun",
            "screenshot_list": "; ".join(
                f"capture {i} : {label}" for i, (_, label) in enumerate(screenshots, 1)
            )
            or "aucune capture",
        }

    # --- contrôle de la sortie -----------------------------------------------------------------------

    @staticmethod
    def check(data: dict[str, Any], known: _Known) -> list[str]:
        """Violations des règles du service (au-delà du schéma), formulées pour une réparation."""
        errors: list[str] = []
        logo = data["logo"]
        for key in ("primary_logo_asset_id", "app_icon_candidate_asset_id"):
            if logo[key] is not None and logo[key] not in known.assets:
                errors.append(
                    f"logo.{key} : asset_id inconnu {logo[key]!r} (choisir dans les candidats fournis)"
                )
        if logo["status"] != "not_found" and logo["primary_logo_asset_id"] is None:
            errors.append(f"logo.status = {logo['status']} sans primary_logo_asset_id")
        for i, role in enumerate(data["color_roles"]):
            if role["value"].lower() not in known.colors:
                errors.append(
                    f"color_roles[{i}] : {role['value']} absente des mesures (utiliser une valeur listée)"
                )
            bad = [r for r in role["evidence_refs"] if not known.ref_ok(r)]
            if bad:
                errors.append(f"color_roles[{i}].evidence_refs inconnus : {bad}")
        for i, typo in enumerate(data["typography_roles"]):
            if typo["font_family"].lower() not in known.families:
                errors.append(f"typography_roles[{i}] : police {typo['font_family']!r} non mesurée")
        theme = data["mobile_theme"]
        for name in THEME_COLORS:
            problem = known.color_ok(theme["colors"].get(name))
            if problem:
                errors.append(f"mobile_theme.colors.{name} : {problem}")
        for name in ("heading", "body"):
            problem = known.font_ok(theme["fonts"][name])
            if problem:
                errors.append(f"mobile_theme.fonts.{name} : {problem}")
        for i, obs in enumerate(data["visual_observations"]):
            bad = [r for r in obs["evidence_refs"] if not known.ref_ok(r, tokens=False)]
            if bad or not obs["evidence_refs"]:
                errors.append(
                    f"visual_observations[{i}] : preuves attendues = ids doc_/asset_ fournis"
                    f" (reçu {obs['evidence_refs']})"
                )
        return errors

    async def _repair(
        self,
        run: AgentRun,
        errors: list[str],
        variables: dict[str, Any],
        images: list[str],
        ctx: ProviderCallContext,
    ) -> AgentRun | None:
        """Une réparation : sortie et violations renvoyées au modèle (même prompt, mêmes images)."""
        prompt = load_prompt(ROLE)
        system_vars = set(_VAR.findall(prompt.system))
        system = render(
            prompt.system, {k: v for k, v in variables.items() if k in system_vars}, required=system_vars
        )
        user = render(
            prompt.user_template,
            {k: v for k, v in variables.items() if k not in system_vars},
            required=set(_VAR.findall(prompt.user_template)),
        )
        schema = json.loads(
            (self.settings.schemas_dir / "llm" / f"{prompt.output_schema}.schema.json").read_text(
                encoding="utf-8"
            )
        )
        correction = [
            {"role": "assistant", "content": json.dumps(run.data, ensure_ascii=False)},
            {
                "role": "user",
                "content": "Ta réponse viole les règles de la charte (valeurs non mesurées ou ids inconnus). "
                "Corrige uniquement ces points et renvoie le JSON complet :\n- " + "\n- ".join(errors[:20]),
            },
        ]
        result = await self.llm.structured(
            ROLE, system, user, schema, images=images or None, ctx=ctx, extra_messages=correction
        )
        if validate(prompt.output_schema, result.data):
            return None
        return AgentRun(
            role=ROLE,
            prompt_version=run.prompt_version,
            model=result.model,
            data=result.data,
            attempts=run.attempts + 1,
            input_tokens=run.input_tokens + result.input_tokens,
            output_tokens=run.output_tokens + result.output_tokens,
            duration_ms=run.duration_ms + result.duration_ms,
            repaired_errors=run.repaired_errors + errors,
        )

    # --- exécution -----------------------------------------------------------------------------------

    async def run(self, inputs: BrandInputs, ctx: ProviderCallContext, *, version: int = 1) -> BrandResult:
        known = _Known(inputs)
        reason = None
        if not inputs.sample.measures:
            reason = "aucune page mesurée"
        elif self.llm is None:
            reason = "IA désactivée"
        elif self.vision_calls_max < 1:
            reason = "assets.vision_calls_max = 0"
        if reason:
            design = _Assembler(inputs, known, self.cfg, None, vision_calls=0, screenshots=0).build(version)
            return BrandResult(design, None, corrections=[f"agent non appelé : {reason}"])

        shots = self._screenshots(inputs.sample)
        images = [path for path, _ in shots]
        variables = self._variables(inputs, shots)
        try:
            run = await run_agent(ROLE, variables, llm=self.llm, ctx=ctx, images=images or None)
        except AppError as exc:
            design = _Assembler(inputs, known, self.cfg, None, vision_calls=0, screenshots=0).build(version)
            return BrandResult(
                design,
                None,
                corrections=["charte produite sans IA (échec de l'agent)"],
                errors=[exc.to_dict()],
            )
        errors = self.check(run.data, known)
        repair_errors: list[dict[str, Any]] = []
        if errors and run.attempts < self.vision_calls_max:
            try:
                repaired = await self._repair(run, errors, variables, images, ctx)
            except AppError as exc:  # la première sortie reste utilisable (corrigée par le service)
                repaired = None
                repair_errors.append(exc.to_dict())
            if repaired is not None:
                run = repaired
                errors = self.check(run.data, known)
            else:
                run.attempts += 1  # appel de réparation effectué mais inexploitable

        assembler = _Assembler(
            inputs, known, self.cfg, run.data, vision_calls=run.attempts, screenshots=len(images)
        )
        design = assembler.build(version)
        return BrandResult(design, run, corrections=errors + assembler.corrections, errors=repair_errors)


class _Assembler:
    """Construit `brand-design` : mesures + rôles VALIDES de l'agent ; le reste est complété par les mesures
    (ou, à défaut, par une proposition marquée generated_proposal avec raison)."""

    def __init__(
        self,
        inputs: BrandInputs,
        known: _Known,
        cfg: dict[str, Any],
        data: dict[str, Any] | None,
        *,
        vision_calls: int,
        screenshots: int,
    ) -> None:
        self.inputs, self.known, self.cfg, self.data = inputs, known, cfg, data
        self.vision_calls, self.screenshots = vision_calls, screenshots
        self.corrections: list[str] = []
        self.missing: list[str] = []

    # logos ------------------------------------------------------------------------------------------

    def _logos(self) -> dict[str, Any]:
        det = self.inputs.assets
        primary, status, app_icon = det.primary_logo_ref, det.logo_status, det.app_icon_candidate_ref
        top = det.logo_candidates[0] if det.logo_candidates else None
        reason = f"classement déterministe : score {top.score} ({', '.join(top.reasons)})" if top else None
        if self.data:
            logo = self.data["logo"]
            chosen = logo["primary_logo_asset_id"]
            if logo["status"] == "not_found":
                primary, status, reason = None, "not_found", logo["selection_reason"]
            elif chosen in self.known.assets:
                if chosen != primary:
                    self.corrections.append(
                        f"logo : l'agent préfère {chosen} au classement déterministe ({primary})"
                    )
                primary, status, reason = chosen, logo["status"], logo["selection_reason"]
            else:
                self.corrections.append(
                    f"logo : choix de l'agent {chosen!r} invalide, classement déterministe conservé"
                )
            if logo["app_icon_candidate_asset_id"] in self.known.assets:
                app_icon = logo["app_icon_candidate_asset_id"]
        group = [det.primary_logo_ref, *det.variant_refs] if det.primary_logo_ref else []
        variants = [a for a in group if a and a != primary] if primary in group else []
        if primary is None:
            status = "not_found"
            self.missing.append("logo non trouvé")
        return {
            "status": status,
            "primary_logo_ref": primary,
            "variant_refs": variants,
            "favicon_ref": det.favicon_ref,
            "app_icon_candidate_ref": app_icon,
            "selection_reason": reason,
        }

    # tokens -----------------------------------------------------------------------------------------

    def _design_tokens(self) -> dict[str, Any]:
        tokens = copy.deepcopy(self.inputs.tokens.design_tokens)
        if not self.data:
            return tokens
        colors = tokens.setdefault("colors", [])
        names = {t["token"] for t in colors}
        for role in self.data["color_roles"]:
            value = role["value"].lower()
            matching = [t for t in colors if t["value"].lower() == value]
            if not matching:
                continue  # valeur non mesurée : déjà signalée par check()
            if any(t["role"] == role["role"] for t in matching) or role["role"] == "unknown":
                continue
            unassigned = next((t for t in matching if t["role"] == "unknown"), None)
            if unassigned is not None:
                unassigned["role"] = role["role"]
                continue
            name, n = f"color.{role['role']}", 2
            while name in names:
                name, n = f"color.{role['role']}.{n}", n + 1
            names.add(name)
            colors.append(
                {
                    "token": name,
                    "value": matching[0]["value"],
                    "role": role["role"],
                    "observation_type": "browser_computed",
                    "observed_on": sorted({e for t in matching for e in t.get("observed_on", [])}),
                    "occurrences": sum(t.get("occurrences") or 0 for t in matching),
                    "source_refs": sorted({r for t in matching for r in t["source_refs"]}),
                }
            )
        typography = tokens.setdefault("typography", [])
        present = {t["role"] for t in typography}
        for role in self.data["typography_roles"]:
            if role["role"] in present or role["role"] == "unknown":
                continue
            source = next(
                (t for t in typography if t["font_family"].lower() == role["font_family"].lower()), None
            )
            if source is not None:
                typography.append({**copy.deepcopy(source), "role": role["role"]})
                present.add(role["role"])
        return tokens

    # thème ------------------------------------------------------------------------------------------

    def _measured(self, tokens: dict[str, Any], name: str) -> dict[str, Any] | None:
        for role in _FALLBACK_ROLES.get(name, ()):
            token = next((t for t in tokens["colors"] if t["role"] == role and len(t["value"]) == 7), None)
            if token:
                return {
                    "value": token["value"],
                    "origin": "observed",
                    "based_on_token": token["token"],
                    "reason": f"repris du token mesuré {token['token']}",
                }
        return None

    def _best_on(self, background: str, candidates: list[str]) -> str:
        return max(candidates, key=lambda c: contrast_check(c, background)["ratio"])

    def _theme_colors(self, tokens: dict[str, Any]) -> dict[str, dict[str, Any]]:
        llm_colors = self.data["mobile_theme"]["colors"] if self.data else {}
        out: dict[str, dict[str, Any]] = {}
        for name in THEME_COLORS:
            proposed = llm_colors.get(name)
            if proposed is not None:
                problem = self.known.color_ok(proposed)
                if problem is None:
                    out[name] = {
                        "value": proposed["value"].lower(),
                        "origin": proposed["origin"],
                        "based_on_token": proposed.get("based_on_token"),
                        "reason": proposed.get("reason"),
                    }
                    continue
                self.corrections.append(f"thème {name} écarté : {problem}")
            measured = self._measured(tokens, name)
            if measured:
                out[name] = measured

        if "background" not in out:
            out["background"] = {
                "value": self.cfg["fallback_background"],
                "origin": "generated_proposal",
                "based_on_token": None,
                "reason": "aucune couleur de fond mesurée",
            }
            self.missing.append("couleur de fond non mesurée (proposition)")
        if "text" not in out:
            out["text"] = {
                "value": self._best_on(out["background"]["value"], self.cfg["fallback_text_colors"]),
                "origin": "generated_proposal",
                "based_on_token": None,
                "reason": "aucune couleur de texte mesurée : la plus contrastée sur le fond",
            }
            self.missing.append("couleur de texte non mesurée (proposition)")
        if "primary" not in out:
            out["primary"] = {**out["text"], "reason": "aucune couleur de marque mesurée : couleur du texte"}
            self.missing.append("couleur primaire non mesurée (proposition)")
        if "text_on_primary" not in out:
            out["text_on_primary"] = self._text_on_primary(tokens, out["primary"]["value"])
        return out

    def _text_on_primary(self, tokens: dict[str, Any], primary: str) -> dict[str, Any]:
        """Texte sur la couleur primaire : un texte mesuré (boutons, en-tête) s'il passe AA, sinon la couleur
        de secours la plus contrastée (generated_proposal)."""
        measured = [
            t
            for t in tokens["colors"]
            if t["role"] in ("button_text", "header_text") and len(t["value"]) == 7
        ]
        passing = [t for t in measured if contrast_check(t["value"], primary)["passes_aa"]]
        if passing:
            best = max(passing, key=lambda t: contrast_check(t["value"], primary)["ratio"])
            return {
                "value": best["value"],
                "origin": "observed",
                "based_on_token": best["token"],
                "reason": "texte mesuré sur fond de marque, contraste AA",
            }
        return {
            "value": self._best_on(primary, self.cfg["fallback_text_colors"]),
            "origin": "generated_proposal",
            "based_on_token": None,
            "reason": "aucun texte mesuré lisible sur la couleur primaire : couleur la plus contrastée",
        }

    def _theme_fonts(self, tokens: dict[str, Any]) -> dict[str, dict[str, Any]]:
        llm_fonts = self.data["mobile_theme"]["fonts"] if self.data else {}
        out = {}
        for name in ("heading", "body"):
            proposed = llm_fonts.get(name)
            if proposed is not None:
                problem = self.known.font_ok(proposed)
                if problem is None:
                    out[name] = {
                        "family": self.known.families.get(proposed["family"].lower(), proposed["family"]),
                        "origin": proposed["origin"],
                        "fallback": proposed.get("fallback"),
                        "reason": proposed.get("reason"),
                    }
                    continue
                self.corrections.append(f"police {name} écartée : {problem}")
            token = next((t for t in tokens["typography"] if t["role"] == name), None)
            if token:
                out[name] = {
                    "family": token["font_family"],
                    "origin": "observed",
                    "fallback": (token.get("fallbacks") or [None])[-1],
                    "reason": f"police {name} mesurée",
                }
            else:
                out[name] = {
                    "family": self.cfg["fallback_font_family"],
                    "origin": "generated_proposal",
                    "fallback": None,
                    "reason": f"police {name} non mesurée",
                }
        return out

    def _contrast_checks(self, colors: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
        checks = []
        for fg, bg in (("text", "background"), ("text_on_primary", "primary"), ("navbar_text", "navbar_bg")):
            if fg not in colors or bg not in colors:
                continue
            fg_value, bg_value = colors[fg]["value"], colors[bg]["value"]
            if from_hex(bg_value).a < 1.0:
                continue
            check = contrast_check(fg_value, bg_value)
            checks.append(check)
            if not check["passes_aa"]:
                self.missing.append(
                    f"contraste insuffisant : {fg} {fg_value} sur {bg} {bg_value}"
                    f" ({check['ratio']}:1 < 4,5:1)"
                )
        return checks

    # assemblage -------------------------------------------------------------------------------------

    def build(self, version: int) -> dict[str, Any]:
        logos = self._logos()
        tokens = self._design_tokens()
        colors = self._theme_colors(tokens)
        theme = self.data["mobile_theme"] if self.data else None
        measured_corner = self.inputs.tokens.corner_style
        corner = measured_corner if measured_corner != "unknown" or not theme else theme["corner_style"]
        mobile_theme = {
            "colors": colors,
            "fonts": self._theme_fonts(tokens),
            "corner_style": corner,
            "photo_style": theme["photo_style"] if theme else None,
            "style_keywords": (theme["style_keywords"] if theme else [])[:8],
            "contrast_checks": self._contrast_checks(colors),
        }
        observations = []
        for obs in self.data["visual_observations"] if self.data else []:
            refs = [r for r in obs["evidence_refs"] if self.known.ref_ok(r, tokens=False)]
            if refs:
                observations.append(
                    {
                        "observation": obs["observation"],
                        "observation_type": "vision_inferred",
                        "evidence_refs": refs,
                    }
                )
        proposals = [
            {"proposal": p["proposal"], "rationale": p["rationale"], "based_on_refs": []}
            for p in (self.data["proposals"] if self.data else [])
        ]
        assets = self.inputs.assets.inventory["assets"]
        missing = list(self.inputs.tokens.missing_items) + self.missing
        for item in self.data["missing_items"] if self.data else []:
            if item not in missing:
                missing.append(item)
        design = {
            "schema_version": SCHEMA_VERSION,
            "project_id": self.inputs.project_id,
            "version": version,
            "logos": logos,
            "design_tokens": tokens,
            "mobile_theme": mobile_theme,
            "visual_observations": observations,
            "proposals": proposals,
            "coverage": {
                "pages_sampled": self.inputs.sample.pages_sampled,
                "logos_found": sum(a["asset_type"] in ("logo", "logo_variant") for a in assets),
                "images_found": sum(
                    a["asset_type"] in ("photo", "background", "illustration", "product_image", "team_photo")
                    for a in assets
                ),
                "elements_measured": self.inputs.sample.elements_measured,
                "screenshots_examined": self.screenshots,
                "vision_calls": self.vision_calls,
                "missing_items": missing,
            },
        }
        problems = validate("brand-design", design)
        if problems:
            raise AppError(ErrorCode.schema_validation, "brand-design invalide : " + "; ".join(problems[:5]))
        return design
