"""Sélection déterministe du contexte envoyé aux agents (version minimale P04).

Toutes les tables construites ici contiennent des valeurs issues du web : l'appelant les passe TOUJOURS par
`untrusted()` avant de les mettre dans une variable de prompt. P08 ajoute le budget en tokens par agent et
la priorisation par pertinence.
"""

from __future__ import annotations

from typing import Any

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
MAX_FACTS = 150
SELECTION_RULE = (
    f"faits non rejetés, triés par famille (identité, contact, lieux, horaires, offre…) puis par "
    f"identifiant ; au plus {MAX_FACTS} faits ; valeurs tronquées à 200 caractères"
)


def _clean(value: Any, limit: int = 200) -> str:
    text = value if isinstance(value, str) else str(value)
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def select_facts(facts: list[dict[str, Any]], limit: int = MAX_FACTS) -> list[dict[str, Any]]:
    rank = {family: i for i, family in enumerate(FAMILY_ORDER)}
    usable = [f for f in facts if f["verification_status"] != "rejected"]
    return sorted(usable, key=lambda f: (rank.get(f["family"], 99), f["fact_id"]))[:limit]


def facts_table(facts: list[dict[str, Any]], columns: tuple[str, ...]) -> str:
    lines = []
    for fact in facts:
        cells = []
        for column in columns:
            if column == "fact_id":
                cells.append(fact["fact_id"])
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


def document_excerpts(documents: list[dict[str, Any]], texts: dict[str, str], per_doc: int = 1500) -> str:
    blocks = []
    for doc in documents:
        text = texts.get(doc["document_id"], "")
        if text.strip():
            blocks.append(f"{doc['document_id']} | {doc.get('final_url') or doc['url']} |\n{text[:per_doc]}")
    return "\n\n".join(blocks) if blocks else "(aucun extrait)"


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
