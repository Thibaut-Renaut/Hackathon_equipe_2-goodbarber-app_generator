"""QaRules (P12) : contrôles déterministes d'un run, Application Readiness Score et sous-scores par axe.

Chaque règle lit des artefacts déjà produits (blueprint, charte, contenus, faits, médias, plan de sync,
registre des sources) ; aucune n'appelle de LLM. Identifiants, catégories, sévérités, seuils, axes et
actions recommandées : config/qa_rules.json. Formule (ADR-076) : poids = severity_weights[sévérité],
apport = poids × status_factors[statut] ; score = somme des apports / somme des poids des checks exécutés
× 100 (not_run exclu, null si rien n'a été exécuté). Même formule par axe, restreinte à ses checks.

Statuts : passed / warning (à revoir, demi-poids) / failed / not_run (artefact absent : la règle ne
s'applique pas encore, par exemple la sync avant approbation).
"""

from __future__ import annotations

import unicodedata
from collections.abc import Iterable
from typing import Any

from app.contracts.schema_registry import schema_version, validate
from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.services.color import contrast_ratio, passes_aa
from app.services.gap_filler import detect_gaps
from app.services.intake import now_iso

RISKY_RIGHTS = {"restricted", "not_reusable"}
UNKNOWN_RIGHTS = {"unknown"}
DOUBTFUL_FACTS = {"disputed", "outdated", "rejected"}
NOT_SYNCED = {"draft", "dry_run_ok", "dry_run_failed", "awaiting_approval"}
SECTION_REF_KINDS_WITHOUT_CONTENT = {"form"}


def _config() -> dict[str, Any]:
    return get_settings().config["qa_rules"]


class _Checks:
    """Accumule les checks au format du qa-report (catégorie et sévérité lues dans la config)."""

    def __init__(self) -> None:
        self.rules = {r["check_id"]: r for r in _config()["rules"]}
        self.items: list[dict[str, Any]] = []

    def add(
        self,
        check_id: str,
        status: str,
        message: str,
        refs: Iterable[str] = (),
        method: str = "rule",
    ) -> None:
        rule = self.rules[check_id]
        self.items.append(
            {
                "check_id": check_id,
                "category": rule["category"],
                "method": method,
                "status": status,
                "severity": rule["severity"],
                "message": message,
                "related_refs": list(dict.fromkeys(refs))[:20],
            }
        )

    def skip(self, check_ids: Iterable[str], reason: str) -> None:
        for check_id in check_ids:
            self.add(check_id, "not_run", reason)


def _status(ok: bool, *, soft: bool = False) -> str:
    return "passed" if ok else ("warning" if soft else "failed")


def _norm(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return " ".join(folded.lower().split())


def score(checks: list[dict[str, Any]], cfg: dict[str, Any] | None = None) -> float | None:
    cfg = cfg or _config()
    ran = [c for c in checks if c["status"] != "not_run"]
    if not ran:
        return None
    weights, factors = cfg["severity_weights"], cfg["status_factors"]
    total = sum(weights[c["severity"]] for c in ran)
    got = sum(weights[c["severity"]] * factors[c["status"]] for c in ran)
    return round(100 * got / total, 1)


def axis_scores(checks: list[dict[str, Any]], cfg: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    cfg = cfg or _config()
    by_id = {c["check_id"]: c for c in checks}
    out = []
    for axis in cfg["axes"]:
        mine = [by_id[i] for i in axis["check_ids"] if i in by_id]
        out.append(
            {
                "axis_id": axis["axis_id"],
                "label": axis["label"],
                "score": score(mine, cfg),
                "checks_run": sum(c["status"] != "not_run" for c in mine),
                "checks_passed": sum(c["status"] == "passed" for c in mine),
                "check_ids": [c["check_id"] for c in mine],
            }
        )
    return out


# -- références utilisées par l'app -------------------------------------------------------------------


def _used_content_ids(blueprint: dict[str, Any]) -> list[str]:
    return list(dict.fromkeys(c for s in blueprint["sections"] for c in s["content_refs"]))


def _used_asset_ids(blueprint: dict[str, Any], contents: list[dict[str, Any]]) -> list[str]:
    ident, home = blueprint["app_identity"], blueprint.get("home") or {}
    ids = [ident.get("icon_asset_ref"), ident.get("logo_asset_ref"), home.get("hero_asset_ref")]
    ids += [a for s in blueprint["sections"] for a in s.get("asset_refs", [])]
    ids += [a for c in contents for a in c.get("asset_refs", [])]
    return list(dict.fromkeys(i for i in ids if i))


def _used_fact_ids(blueprint: dict[str, Any], contents: list[dict[str, Any]]) -> list[str]:
    ids = list(blueprint["app_identity"].get("fact_refs", []))
    ids += [f for s in blueprint["sections"] for f in s.get("fact_refs", [])]
    ids += [f for c in contents for f in c.get("fact_refs", [])]
    return list(dict.fromkeys(ids))


# -- règles par axe -----------------------------------------------------------------------------------


def _visual_identity(c: _Checks, blueprint: dict[str, Any] | None, brand: dict[str, Any] | None) -> None:
    ids = ["brand.logo_present", "brand.colors_observed", "brand.contrast_aa", "brand.theme_matches_brand"]
    if brand is None:
        c.skip(ids, "Pas de charte graphique")
        return
    logos = brand["logos"]
    logo = logos.get("primary_logo_ref")
    used = blueprint["app_identity"].get("logo_asset_ref") if blueprint else logo
    if logos["status"] == "found" and logo and used:
        c.add("brand.logo_present", "passed", "Logo retenu dans la charte et utilisé par l'app", [logo])
    elif logos["status"] in ("found", "found_low_quality") and logo:
        why = "de qualité insuffisante" if logos["status"] == "found_low_quality" else "non utilisé par l'app"
        c.add("brand.logo_present", "warning", f"Logo {why}", [logo])
    else:
        c.add("brand.logo_present", "failed", "Aucun logo exploitable trouvé")

    theme = brand["mobile_theme"]
    primary = theme["colors"].get("primary") or {}
    origin = primary.get("origin")
    c.add(
        "brand.colors_observed",
        {"observed": "passed", "adapted": "warning"}.get(origin, "failed"),
        {
            "observed": f"Couleur principale {primary.get('value')} reprise du site",
            "adapted": f"Couleur principale {primary.get('value')} adaptée du site ({primary.get('reason')})",
        }.get(origin, "Couleur principale proposée, non observée sur le site"),
        [r for r in [primary.get("based_on_token")] if r],
    )

    colors = (blueprint or {}).get("theme", {}).get("colors") or {
        k: v["value"] for k, v in theme["colors"].items() if isinstance(v, dict) and v.get("value")
    }
    pairs = [("text_on_primary", "primary"), ("text", "background")]
    measured, bad = [], []
    for fg, bg in pairs:
        if colors.get(fg) and colors.get(bg):
            ratio = contrast_ratio(colors[fg], colors[bg])
            measured.append(f"{fg}/{bg} {ratio:.1f}:1")
            if not passes_aa(ratio):
                bad.append(f"{colors[fg]} sur {colors[bg]} ({ratio:.1f}:1)")
    if not measured:
        c.add("brand.contrast_aa", "not_run", "Couleurs de texte et de fond non définies")
    else:
        c.add(
            "brand.contrast_aa",
            _status(not bad),
            "Contrastes AA respectés (" + ", ".join(measured) + ")"
            if not bad
            else "Contraste insuffisant : " + ", ".join(bad),
        )

    if blueprint is None:
        c.add("brand.theme_matches_brand", "not_run", "Pas de blueprint")
    else:
        drift = [
            f"{k} {blueprint['theme']['colors'].get(k)} ≠ {v['value']}"
            for k, v in theme["colors"].items()
            if isinstance(v, dict)
            and v.get("value")
            and blueprint["theme"]["colors"].get(k)
            and blueprint["theme"]["colors"][k].upper() != v["value"].upper()
        ]
        c.add(
            "brand.theme_matches_brand",
            _status(not drift, soft=True),
            "Thème de l'app identique à la charte"
            if not drift
            else "Écarts avec la charte : " + "; ".join(drift),
        )


def _is_empty(section: dict[str, Any]) -> bool:
    """Rubrique sans rien à afficher : ni contenu, ni jeu open data, ni URL de flux ou de page."""
    src = section["data_source"]
    kind = src["kind"]
    if kind in ("content_items", "static_content"):
        return not section["content_refs"]
    if kind == "open_data":
        return not src.get("open_data_source_ref")
    if kind in ("external_url", "rss_feed"):
        return not src.get("url")
    return kind == "none"


def _section_structure(
    c: _Checks, blueprint: dict[str, Any] | None, plan: dict[str, Any] | None, th: dict[str, Any]
) -> None:
    ids = [
        "structure.section_count",
        "content.no_empty_section",
        "structure.sections_justified",
        "structure.unique_section_titles",
    ]
    if blueprint is None:
        c.skip([*ids, "gb.all_sections_mapped_or_manual"], "Pas de blueprint")
        return
    sections = blueprint["sections"]
    n, lo, hi = len(sections), th["sections_min"], th["sections_max"]
    c.add(
        "structure.section_count",
        _status(lo <= n <= hi, soft=n > 0),
        f"{n} rubrique(s) (attendu : {lo} à {hi})",
    )

    empty = [s["section_id"] for s in sections if _is_empty(s)]
    c.add(
        "content.no_empty_section",
        _status(not empty),
        "Toutes les rubriques ont une source de contenu"
        if not empty
        else f"{len(empty)} rubrique(s) sans contenu ni source",
        empty,
    )

    unjustified = [
        s["section_id"]
        for s in sections
        if not (s["content_refs"] or s.get("fact_refs") or s.get("feature_refs"))
        and s["data_source"]["kind"] not in ("open_data", "external_url", "rss_feed")
        and s["data_source"]["kind"] not in SECTION_REF_KINDS_WITHOUT_CONTENT
    ]
    c.add(
        "structure.sections_justified",
        _status(not unjustified, soft=True),
        "Chaque rubrique s'appuie sur des faits, contenus ou fonctionnalités"
        if not unjustified
        else f"{len(unjustified)} rubrique(s) sans élément de preuve",
        unjustified,
    )

    seen: dict[str, str] = {}
    dupes = []
    for s in sections:
        key = _norm(s["title"])
        if key in seen:
            dupes += [seen[key], s["section_id"]]
        seen.setdefault(key, s["section_id"])
    c.add(
        "structure.unique_section_titles",
        _status(not dupes, soft=True),
        "Titres de rubriques distincts" if not dupes else "Titres de rubriques en double",
        dupes,
    )

    if plan is None:
        c.add("gb.all_sections_mapped_or_manual", "not_run", "Pas de plan de synchronisation")
        return
    status = {m["blueprint_element"]: m["mapping_status"] for m in plan["mappings"]}
    manual = {t.get("blueprint_element") for t in plan["manual_checklist"]}
    blocked, unplanned_manual = [], []
    for s in sections:
        st = status.get(s["section_id"])
        if s["section_type"] == "home" and st is None:
            continue  # l'accueil vient du template GoodBarber (GOODBARBER_FINDINGS § 6)
        if st in ("direct", "approximate"):
            continue
        if st == "manual_required":
            if s["section_id"] not in manual:
                unplanned_manual.append(s["section_id"])
            continue
        blocked.append(s["section_id"])
    if blocked:
        c.add(
            "gb.all_sections_mapped_or_manual",
            "failed",
            f"{len(blocked)} rubrique(s) non réalisable(s) dans GoodBarber (non mappée ou non supportée)",
            blocked,
        )
    elif unplanned_manual:
        c.add(
            "gb.all_sections_mapped_or_manual",
            "warning",
            f"{len(unplanned_manual)} rubrique(s) manuelle(s) absente(s) de la checklist",
            unplanned_manual,
        )
    else:
        c.add("gb.all_sections_mapped_or_manual", "passed", "Chaque rubrique est mappée ou prévue à la main")


def _content_quality(
    c: _Checks,
    blueprint: dict[str, Any] | None,
    package: dict[str, Any] | None,
    assets: list[dict[str, Any]],
    th: dict[str, Any],
) -> int:
    """Renvoie le nombre de médias à droits inconnus/restreints utilisés (coverage_summary)."""
    ids = [
        "content.generated_flagged_and_in_review",
        "content.generated_share",
        "content.mobile_format",
        "content.no_outdated_used",
        "assets.no_unknown_rights_published",
    ]
    if blueprint is None or package is None:
        c.skip(ids, "Pas de blueprint ou de contenus")
        return 0
    by_id = {i["content_id"]: i for i in package["items"]}
    used = [by_id[i] for i in _used_content_ids(blueprint) if i in by_id]
    generated = [i for i in used if i["origin_type"] == "generated_proposal"]

    unflagged = [i["content_id"] for i in generated if i["status"] not in ("needs_review", "rejected")]
    sections_hiding = [
        s["section_id"]
        for s in blueprint["sections"]
        if not s.get("contains_generated_content", False)
        and any(by_id.get(r, {}).get("origin_type") == "generated_proposal" for r in s["content_refs"])
    ]
    if not generated:
        c.add("content.generated_flagged_and_in_review", "passed", "Aucun contenu généré utilisé")
    else:
        bad = unflagged + sections_hiding
        c.add(
            "content.generated_flagged_and_in_review",
            _status(not bad),
            f"{len(generated)} contenu(s) généré(s), tous signalés et soumis à validation"
            if not bad
            else "Contenu généré non signalé (statut ou rubrique)",
            bad or [i["content_id"] for i in generated],
        )

    if not used:
        c.add("content.generated_share", "not_run", "Aucun contenu utilisé")
    else:
        share = len(generated) / len(used)
        c.add(
            "content.generated_share",
            _status(share <= th["generated_share_max"], soft=True),
            f"{len(generated)} contenu(s) généré(s) sur {len(used)} utilisé(s) ({share:.0%})",
            [i["content_id"] for i in generated],
        )

    too_long = [
        i["content_id"]
        for i in used
        if len(i["title"]) > th["content_title_max_chars"]
        or len(i.get("summary") or "") > th["content_summary_max_chars"]
    ]
    c.add(
        "content.mobile_format",
        "not_run" if not used else _status(not too_long, soft=True),
        "Aucun contenu utilisé"
        if not used
        else (
            "Titres et résumés au format mobile"
            if not too_long
            else f"{len(too_long)} contenu(s) au titre ou résumé trop long"
        ),
        too_long,
    )

    stale = [i["content_id"] for i in used if i["status"] in ("outdated", "rejected")]
    missing = [r for r in _used_content_ids(blueprint) if r not in by_id]
    c.add(
        "content.no_outdated_used",
        _status(not stale),
        "Aucun contenu périmé ou rejeté utilisé"
        if not stale
        else f"{len(stale)} contenu(s) périmé(s) ou rejeté(s)",
        stale + missing,
    )

    assets_by_id = {a["asset_id"]: a for a in assets}
    used_assets = [assets_by_id[a] for a in _used_asset_ids(blueprint, used) if a in assets_by_id]
    risky = [a["asset_id"] for a in used_assets if a["reuse_status"] in RISKY_RIGHTS]
    unknown = [a["asset_id"] for a in used_assets if a["reuse_status"] in UNKNOWN_RIGHTS]
    if risky:
        c.add(
            "assets.no_unknown_rights_published",
            "failed",
            f"{len(risky)} média(s) utilisé(s) sans droit de réutilisation",
            risky + unknown,
        )
    elif unknown:
        c.add(
            "assets.no_unknown_rights_published",
            "warning",
            f"{len(unknown)} média(s) utilisé(s) aux droits inconnus",
            unknown,
        )
    else:
        c.add(
            "assets.no_unknown_rights_published",
            "passed",
            f"{len(used_assets)} média(s) utilisé(s), droits présumés ou confirmés",
        )
    return len(risky) + len(unknown)


def _information_reliability(
    c: _Checks,
    blueprint: dict[str, Any] | None,
    package: dict[str, Any] | None,
    facts: list[dict[str, Any]],
    assets: list[dict[str, Any]],
    th: dict[str, Any],
) -> None:
    observed = [f for f in facts if f["fact_kind"] == "observed" and f["verification_status"] != "rejected"]
    unquoted = [f["fact_id"] for f in observed if not all(e.get("quote_verified") for e in f["evidence"])]
    c.add(
        "prov.observed_have_verified_quote",
        "not_run" if not observed else _status(not unquoted),
        "Aucun fait observé"
        if not observed
        else (
            f"{len(observed)} fait(s) observé(s), tous avec une citation vérifiée"
            if not unquoted
            else f"{len(unquoted)} fait(s) observé(s) sans citation vérifiée"
        ),
        unquoted,
    )

    contents = (package or {}).get("items", [])
    if blueprint is None:
        c.skip(["prov.refs_resolve", "prov.no_disputed_facts_used"], "Pas de blueprint")
    else:
        known_facts = {f["fact_id"] for f in facts}
        known_contents = {i["content_id"] for i in contents}
        known_assets = {a["asset_id"] for a in assets}
        missing = [r for r in blueprint["app_identity"].get("fact_refs", []) if r not in known_facts]
        for s in blueprint["sections"]:
            missing += [r for r in s["content_refs"] if r not in known_contents]
            missing += [r for r in s.get("fact_refs", []) if r not in known_facts]
            missing += [r for r in s.get("asset_refs", []) if r not in known_assets]
        c.add(
            "prov.refs_resolve",
            _status(not missing),
            "Toutes les références du blueprint existent"
            if not missing
            else f"{len(missing)} référence(s) introuvable(s)",
            missing,
        )
        by_id = {f["fact_id"]: f for f in facts}
        used_contents = [i for i in contents if i["content_id"] in set(_used_content_ids(blueprint))]
        doubtful = [
            r
            for r in _used_fact_ids(blueprint, used_contents)
            if by_id.get(r, {}).get("verification_status") in DOUBTFUL_FACTS
        ]
        c.add(
            "prov.no_disputed_facts_used",
            _status(not doubtful, soft=True),
            "Aucune information contestée ou périmée utilisée"
            if not doubtful
            else f"{len(doubtful)} information(s) contestée(s), périmée(s) ou rejetée(s) utilisée(s)",
            doubtful,
        )

    gaps = detect_gaps(get_settings().config["gap_filler"], facts, assets)
    labels = [g.label for g in gaps]
    c.add(
        "coverage.key_families_found",
        "passed" if not gaps else ("failed" if len(gaps) >= th["key_family_gaps_failed_from"] else "warning"),
        "Informations essentielles trouvées (identité, contact, offre, horaires, logo)"
        if not gaps
        else "Manquant : " + ", ".join(labels),
        [g.key for g in gaps],
    )


def _navigation(c: _Checks, blueprint: dict[str, Any] | None, th: dict[str, Any]) -> None:
    ids = [
        "nav.items_point_to_existing_sections",
        "nav.pattern_fits_items",
        "nav.sections_reachable",
        "nav.label_length",
    ]
    if blueprint is None:
        c.skip(ids, "Pas de blueprint")
        return
    section_ids = {s["section_id"] for s in blueprint["sections"]}
    nav = blueprint["navigation"]
    items = nav["items"]
    bad = [i["section_ref"] for i in items if i["section_ref"] not in section_ids]
    orders_ok = sorted(i["order"] for i in items) == list(range(1, len(items) + 1))
    ok = bool(items) and not bad and orders_ok
    c.add(
        "nav.items_point_to_existing_sections",
        _status(ok),
        "Navigation cohérente" if ok else "Navigation incohérente (vide, cible inconnue ou ordre)",
        bad,
    )

    pattern, n = nav["pattern"], len(items)
    if pattern == "tab_bar":
        fits, soft = n <= th["tab_bar_max_items"], False
    elif pattern == "unknown":
        fits, soft = False, True
    else:
        fits, soft = True, False
    c.add(
        "nav.pattern_fits_items",
        _status(fits, soft=soft),
        f"Modèle {pattern} adapté à {n} entrée(s)"
        if fits
        else f"Modèle {pattern} inadapté à {n} entrée(s) "
        f"(barre d'onglets : {th['tab_bar_max_items']} au plus)",
    )

    home = blueprint.get("home") or {}
    reachable = {i["section_ref"] for i in items} | set(home.get("highlight_section_refs", []))
    cta = (home.get("primary_cta") or {}).get("target")
    if cta in section_ids:
        reachable.add(cta)
    orphans = [s["section_id"] for s in blueprint["sections"] if s["section_id"] not in reachable]
    bad_highlights = [r for r in home.get("highlight_section_refs", []) if r not in section_ids]
    c.add(
        "nav.sections_reachable",
        _status(not orphans and not bad_highlights, soft=not bad_highlights),
        "Toutes les rubriques sont accessibles"
        if not orphans and not bad_highlights
        else f"{len(orphans)} rubrique(s) inaccessible(s), "
        f"{len(bad_highlights)} mise(s) en avant invalide(s)",
        orphans + bad_highlights,
    )

    long_labels = [i["label"] for i in items if len(i["label"]) > th["nav_label_max_chars"]]
    c.add(
        "nav.label_length",
        _status(not long_labels, soft=True),
        "Libellés courts" if not long_labels else "Libellés trop longs : " + ", ".join(long_labels),
    )


def _technical(
    c: _Checks,
    plan: dict[str, Any] | None,
    preview: dict[str, Any] | None,
    sources: list[dict[str, Any]],
    cost_spent: float | None,
    cost_limit: float | None,
) -> None:
    if plan is None or plan["status"] in NOT_SYNCED:
        c.add(
            "sync.remote_state_matches_plan",
            "not_run",
            "Synchronisation non exécutée (plan non approuvé)",
            method="remote_read",
        )
    else:
        unverified = [o["op_id"] for o in plan["operations"] if o["status"] not in ("verified", "executed")]
        c.add(
            "sync.remote_state_matches_plan",
            _status(not unverified),
            "Toutes les opérations sont vérifiées par relecture"
            if not unverified
            else f"{len(unverified)} opération(s) non vérifiée(s)",
            unverified,
            method="remote_read",
        )
    if preview and preview.get("screenshot_paths"):
        c.add(
            "preview.captured",
            "passed",
            "Capture de l'aperçu GoodBarber enregistrée",
            preview["screenshot_paths"],
            method="remote_read",
        )
    else:
        c.add(
            "preview.captured",
            "not_run",
            (preview or {}).get("note") or "Aperçu non capturé",
            method="remote_read",
        )

    open_data = [s for s in sources if s.get("source_type") == "open_data" and s.get("status") != "rejected"]
    if not open_data:
        c.add("open_data.license_cited", "not_run", "Aucune source open data retenue")
    else:
        unlicensed = [s["source_id"] for s in open_data if not ((s.get("open_data") or {}).get("license"))]
        c.add(
            "open_data.license_cited",
            _status(not unlicensed),
            f"{len(open_data)} jeu(x) open data, licence citée"
            if not unlicensed
            else f"{len(unlicensed)} jeu(x) open data sans licence",
            unlicensed,
        )

    if cost_spent is None or cost_limit is None:
        c.add("cost.within_budget", "not_run", "Coût ou budget inconnu")
    else:
        c.add(
            "cost.within_budget",
            _status(cost_spent <= cost_limit),
            f"Coût connu {cost_spent:.4f} $ pour un budget de {cost_limit} $",
        )


def run_qa(
    *,
    project_id: str,
    run_id: str,
    blueprint: dict[str, Any] | None,
    blueprint_ref: str | None,
    plan: dict[str, Any] | None,
    plan_ref: str | None,
    brand: dict[str, Any] | None,
    content_package: dict[str, Any] | None,
    facts: list[dict[str, Any]],
    assets: list[dict[str, Any]],
    sources: list[dict[str, Any]],
    coverage: dict[str, int],
    preview: dict[str, Any] | None,
    cost_spent: float | None = None,
    cost_limit: float | None = None,
) -> dict[str, Any]:
    cfg = _config()
    th = cfg["thresholds"]
    c = _Checks()
    _visual_identity(c, blueprint, brand)
    _section_structure(c, blueprint, plan, th)
    rights = _content_quality(c, blueprint, content_package, assets, th)
    _information_reliability(c, blueprint, content_package, facts, assets, th)
    _navigation(c, blueprint, th)
    _technical(c, plan, preview, sources, cost_spent, cost_limit)
    checks = c.items

    failed = [x for x in checks if x["status"] == "failed"]
    warned = [x for x in checks if x["status"] == "warning"]
    blocking = [x["message"] for x in failed if x["severity"] in ("critical", "high")]
    overall = "failed" if blocking else ("passed_with_warnings" if failed or warned else "passed")
    actions = [c.rules[x["check_id"]]["action"] for x in failed + warned]
    actions += [t["task"] for t in (plan or {}).get("manual_checklist", []) if not t.get("done")]
    report = {
        "schema_version": schema_version("qa-report"),
        "project_id": project_id,
        "run_id": run_id,
        "created_at": now_iso(),
        "blueprint_ref": blueprint_ref,
        "sync_plan_ref": plan_ref,
        "overall_status": overall,
        "readiness_score": score(checks, cfg),
        "axis_scores": axis_scores(checks, cfg),
        "checks": checks,
        "coverage_summary": {**coverage, "assets_unknown_rights_used": rights},
        "blocking_issues": blocking,
        "recommended_actions": list(dict.fromkeys(actions)),
    }
    errors = validate("qa-report", report)
    if errors:
        raise AppError(ErrorCode.schema_validation, "qa-report invalide : " + " ; ".join(errors[:5]))
    return report


def scores_view(report: dict[str, Any]) -> dict[str, Any]:
    """Vue compacte d'un qa-report pour l'affichage (GET /api/runs/{id}/scores) : score global,
    5 axes avec leurs contrôles, contrôles techniques hors axe, problèmes bloquants, actions."""
    by_id = {c["check_id"]: c for c in report["checks"]}

    def brief(check: dict[str, Any]) -> dict[str, Any]:
        keys = ("check_id", "status", "severity", "message", "related_refs")
        return {k: check[k] for k in keys}

    in_axes = {i for a in report["axis_scores"] for i in a["check_ids"]}
    return {
        "readiness_score": report["readiness_score"],
        "overall_status": report["overall_status"],
        "axes": [
            {**a, "checks": [brief(by_id[i]) for i in a["check_ids"] if i in by_id]}
            for a in report["axis_scores"]
        ],
        "other_checks": [brief(c) for c in report["checks"] if c["check_id"] not in in_axes],
        "blocking_issues": report["blocking_issues"],
        "recommended_actions": report["recommended_actions"],
        "created_at": report["created_at"],
    }
