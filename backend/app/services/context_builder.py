"""Sélection déterministe du contexte envoyé aux agents (P08 : budget en tokens par agent).

Règle : faits non rejetés (ni doublons déclarés), triés par famille (identité, contact, lieux, horaires,
offre…), puis statut de vérification, puis confiance décroissante, puis identifiant ; ajoutés tant que la
table estimée tient dans le budget de l'agent (`max_input_tokens_per_call` de sa policy × `facts_share` de
`config/context.json`). La règle et les compteurs sont rendus avec la sélection pour être journalisés.

Toutes les tables construites ici contiennent des valeurs issues du web : l'appelant les passe TOUJOURS par
`untrusted()` avant de les mettre dans une variable de prompt.
"""

from __future__ import annotations

import math
import zlib
from dataclasses import dataclass, field
from typing import Any

from app.core.config import get_settings

FAMILY_ORDER = [
    "identity",
    "contact",
    "locations",
    "opening_hours",
    "activity",
    "offerings",
    "pricing",
    "audiences",
    "positioning",
    "tone_of_voice",
    "events",
    "news",
    "content",
    "history",
    "reviews_testimonials",
    "partners",
    "policies_faq",
    "accessibility",
    "languages",
    "digital_presence",
    "operations",
    "digital_features",
    "brand_visual",
    "media",
    "competitors",
    "legal",
    "other",
]
DEFAULT_COLUMNS = ("fact_id", "family", "predicate", "value", "source")
# Règle de `select_facts` (sans budget), citée telle quelle par les nœuds qui ne passent pas de budget.
SELECTION_RULE = (
    "faits non rejetés et non doublons, triés par famille, statut de vérification, confiance décroissante "
    "puis identifiant ; plafond config/context.json (max_facts, max_value_chars)"
)
REUSABLE = {"licensed", "open_license", "permission_confirmed", "owned_by_entity_presumed", "unknown"}


def _cfg() -> dict[str, Any]:
    return get_settings().config["context"]


def estimate_tokens(text: str) -> int:
    return math.ceil(len(text) / _cfg()["chars_per_token"]) if text else 0


def budget_for(node_id: str, policy: dict[str, Any] | None, kind: str = "facts") -> int | None:
    """Budget en tokens d'une partie du contexte ; None si la policy ne plafonne pas les entrées."""
    max_tokens = (policy or {}).get("max_input_tokens_per_call")
    share = _cfg().get(f"{kind}_share", {}).get(node_id)
    if not max_tokens or share is None:
        return None
    return int(max_tokens * share)


FACT_ID_KEYS = ("fact_ids", "summary_fact_ids")


def make_alias(code: str, number: int) -> str:
    """Alias court d'un fait dans un prompt : code famille + numéro + lettre de contrôle (ex. ct12k).
    Une faute sur le numéro change la lettre attendue : alias recopié de travers = inconnu, donc détecté."""
    letters = _cfg()["alias_check_letters"]
    base = f"{code}{number}"
    return base + letters[zlib.crc32(base.encode()) % len(letters)]


@dataclass
class Selection:
    facts: list[dict[str, Any]]
    table: str
    rule: str
    counts: dict[str, int] = field(default_factory=dict)
    aliases: dict[str, str] = field(default_factory=dict)  # fact_id -> alias montré au modèle

    @property
    def ids(self) -> set[str]:
        return {f["fact_id"] for f in self.facts}

    def alias(self, fact_id: str) -> str | None:
        return self.aliases.get(fact_id)

    def to_real(self, data: Any) -> Any:
        """Sortie du modèle : alias → fact_id dans les champs de références (`fact_ids`, `summary_fact_ids`).
        Un alias inconnu est laissé tel quel : la vérification le signale comme identifiant inconnu."""
        reverse = {a: f for f, a in self.aliases.items()}
        if isinstance(data, dict):
            return {
                k: [reverse.get(i, i) for i in v]
                if k in FACT_ID_KEYS and isinstance(v, list)
                else self.to_real(v)
                for k, v in data.items()
            }
        if isinstance(data, list):
            return [self.to_real(v) for v in data]
        return data

    def summary(self) -> str:
        c = self.counts
        budget = f"budget {c['budget_tokens']} tokens" if c.get("budget_tokens") else "sans budget"
        return (
            f"contexte : {c['selected']}/{c['available']} faits ({budget}, ~{c['estimated_tokens']} tokens ; "
            f"{c['excluded_rejected']} rejeté(s), {c['excluded_duplicates']} doublon(s), "
            f"{c['dropped_budget']} hors budget)"
        )


def _sort_key(fact: dict[str, Any]) -> tuple[Any, ...]:
    family_rank = {family: i for i, family in enumerate(FAMILY_ORDER)}
    status_rank = {s: i for i, s in enumerate(_cfg()["verification_rank"])}
    confidence = (fact.get("confidence") or {}).get("score")
    return (
        family_rank.get(fact["family"], len(FAMILY_ORDER)),
        status_rank.get(fact["verification_status"], len(status_rank)),
        -(confidence if confidence is not None else -1.0),
        fact["fact_id"],
    )


def select_context(
    facts: list[dict[str, Any]],
    *,
    budget_tokens: int | None = None,
    columns: tuple[str, ...] = DEFAULT_COLUMNS,
    limit: int | None = None,
) -> Selection:
    cfg = _cfg()
    limit = limit or cfg["max_facts"]
    rejected = [f for f in facts if f["verification_status"] == "rejected"]
    duplicates = [f for f in facts if f["verification_status"] != "rejected" and f.get("duplicate_of")]
    usable = sorted(
        (f for f in facts if f["verification_status"] != "rejected" and not f.get("duplicate_of")),
        key=_sort_key,
    )
    chosen: list[dict[str, Any]] = []
    lines: list[str] = []
    used = 0
    dropped = 0
    aliases: dict[str, str] = {}
    numbers: dict[str, int] = {}
    codes = cfg["alias_family_codes"]
    for fact in usable:
        if len(chosen) >= limit:
            dropped += 1
            continue
        code = codes.get(fact["family"], cfg["alias_default_code"])
        alias = make_alias(code, numbers.get(code, 0) + 1)
        line = facts_table([fact], columns, aliases={fact["fact_id"]: alias})
        cost = estimate_tokens(line + "\n")
        if budget_tokens is not None and used + cost > budget_tokens:
            dropped += 1
            continue
        numbers[code] = numbers.get(code, 0) + 1
        aliases[fact["fact_id"]] = alias
        chosen.append(fact)
        lines.append(line)
        used += cost
    rule = (
        "faits non rejetés et non doublons, triés par famille, statut de vérification, confiance "
        f"décroissante puis identifiant ; au plus {limit} faits"
        + (f" et {budget_tokens} tokens estimés" if budget_tokens is not None else "")
        + f" ; valeurs tronquées à {cfg['max_value_chars']} caractères"
    )
    return Selection(
        facts=chosen,
        table="\n".join(lines) if lines else "(aucun fait)",
        rule=rule,
        counts={
            "available": len(facts),
            "excluded_rejected": len(rejected),
            "excluded_duplicates": len(duplicates),
            "selected": len(chosen),
            "dropped_budget": dropped,
            "estimated_tokens": used,
            "budget_tokens": budget_tokens or 0,
        },
        aliases=aliases,
    )


def select_facts(facts: list[dict[str, Any]], limit: int | None = None) -> list[dict[str, Any]]:
    """Compatibilité P04 : sélection sans budget."""
    return select_context(facts, limit=limit).facts


def _clean(value: Any, limit: int | None = None) -> str:
    limit = limit or _cfg()["max_value_chars"]
    text = value if isinstance(value, str) else str(value)
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def facts_table(
    facts: list[dict[str, Any]], columns: tuple[str, ...], aliases: dict[str, str] | None = None
) -> str:
    """`aliases` : fact_id -> alias court à afficher dans la colonne fact_id (prompts des agents P08)."""
    lines = []
    for fact in facts:
        cells = []
        for column in columns:
            if column == "fact_id":
                cells.append((aliases or {}).get(fact["fact_id"], fact["fact_id"]))
            elif column == "family":
                cells.append(fact["family"])
            elif column == "predicate":
                cells.append(fact["predicate"])
            elif column == "value":
                cells.append(_clean(fact["value"]))
            elif column == "source":
                prov = fact["provenance"][0] if fact["provenance"] else {}
                cells.append(
                    f"{prov.get('canonical_url') or prov.get('document_id') or '—'} "
                    f"({prov.get('extraction_method', '?')})"
                )
            elif column == "document":
                cells.append(fact["evidence"][0]["document_id"] if fact["evidence"] else "—")
            elif column == "confidence":
                conf = fact.get("confidence")
                cells.append(f"{conf['score']:.2f}" if conf else "non évaluée")
            elif column == "status":
                cells.append(fact["verification_status"])
        lines.append(" | ".join(cells))
    return "\n".join(lines) if lines else "(aucun fait)"


def document_excerpts(
    documents: list[dict[str, Any]],
    texts: dict[str, str],
    per_doc: int | None = None,
    budget_tokens: int | None = None,
) -> str:
    per_doc = per_doc or _cfg()["excerpt_chars_per_document"]
    blocks: list[str] = []
    used = 0
    for doc in documents:
        text = texts.get(doc["document_id"], "")
        if not text.strip():
            continue
        block = f"{doc['document_id']} | {doc.get('final_url') or doc['url']} |\n{text[:per_doc]}"
        cost = estimate_tokens(block)
        if budget_tokens is not None and used + cost > budget_tokens:
            break
        blocks.append(block)
        used += cost
    return "\n\n".join(blocks) if blocks else "(aucun extrait)"


def reusable_assets(assets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Médias proposables aux agents : jamais `restricted` ni `not_reusable`."""
    return [a for a in assets if a.get("reuse_status") in REUSABLE]


def assets_table(assets: list[dict[str, Any]]) -> str:
    lines = []
    for asset in assets:
        ctx = asset.get("detection_context") or {}
        meta = asset.get("detected_metadata") or {}
        size = f"{meta.get('width')}x{meta.get('height')}" if meta.get("width") else "?"
        lines.append(
            f"{asset['asset_id']} | {asset['asset_type']} | {_clean(ctx.get('alt') or '—', 80)} | "
            f"{ctx.get('html_location') or '?'} | {size} | usage : {', '.join(asset['recommended_usage'])}"
            f" | droits : {asset['reuse_status']}"
        )
    return "\n".join(lines) if lines else "(aucun média)"
