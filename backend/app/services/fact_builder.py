"""FactBuilder — vérification des citations et création des `knowledge-fact` canoniques (version P04).

Le LLM (ou l'extraction mécanique) propose ; le service vérifie que la citation figure MOT POUR MOT dans le
texte source (normalisation espaces / casse / apostrophes / espaces insécables seulement), puis crée le fait
avec ses identifiants, sa preuve (offsets) et sa provenance. Citation introuvable ⇒ fait rejeté (compté).
P06 : `normalized_value` calculée ici (Normalizer : E.164, Money, horaires…) ; confiance en consolidation.
"""

from __future__ import annotations

import re
import unicodedata
from functools import lru_cache
from typing import Any

from app.contracts.schema_registry import schema_version, validate
from app.core.ids import new_id
from app.services.intake import now_iso
from app.services.normalizer import normalize

_TRANSLATE = str.maketrans(
    {
        "’": "'",
        "‘": "'",
        "ʼ": "'",
        "“": '"',
        "”": '"',
        "«": '"',
        "»": '"',
        " ": " ",
        " ": " ",
        " ": " ",
        "–": "-",
        "—": "-",
    }
)
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


@lru_cache(maxsize=16)  # une page HTML est relue pour chaque lien / balise : normalisée une seule fois
def _normalized_with_map(text: str) -> tuple[str, tuple[int, ...]]:
    """Texte normalisé + position d'origine de chaque caractère (pour retrouver les offsets)."""
    out: list[str] = []
    index: list[int] = []
    previous_space = True
    for position, char in enumerate(text):
        char = unicodedata.normalize("NFC", char).translate(_TRANSLATE).casefold()
        if char.isspace():
            if previous_space:
                continue
            char, previous_space = " ", True
        else:
            previous_space = False
        for c in char:
            out.append(c)
            index.append(position)
    while out and out[-1] == " ":
        out.pop()
        index.pop()
    return "".join(out), tuple(index)


def find_quote(quote: str, text: str) -> tuple[int, int] | None:
    """Offsets [début, fin[ de la citation dans `text`, ou None si elle n'y figure pas."""
    needle, _ = _normalized_with_map(quote)
    if not needle:
        return None
    haystack, index = _normalized_with_map(text)
    position = haystack.find(needle)
    if position < 0:
        return None
    return index[position], index[position + len(needle) - 1] + 1


def slug(text: str) -> str:
    ascii_text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "_", ascii_text).strip("_") or "x"


class FactBuilder:
    def __init__(self, project_id: str, entity_label: str, *, prompt_version: str | None = None) -> None:
        self.project_id = project_id
        self.entity_label = entity_label
        self.prompt_version = prompt_version
        self.version = schema_version("knowledge-fact")

    def observed(
        self,
        *,
        document: dict[str, Any],
        family: str,
        predicate: str,
        value: Any,
        value_type: str,
        quote: str,
        offsets: tuple[int, int] | None,
        method: str,
        chunk_id: str | None = None,
        heading_path: list[str] | None = None,
        subject_label: str | None = None,
        subject_type: str = "target_entity",
        language: str | None = None,
        unit: str | None = None,
        valid_from: str | None = None,
        valid_to: str | None = None,
        sensitivity: str = "public",
        notes: list[str] | None = None,
    ) -> dict[str, Any]:
        label = subject_label or self.entity_label
        entity_id = "target_entity" if subject_type == "target_entity" else f"{subject_type}:{slug(label)}"
        fact = {
            "schema_version": self.version,
            "fact_id": new_id("fact"),
            "project_id": self.project_id,
            "created_at": now_iso(),
            "subject": {"entity_id": entity_id, "label": label, "entity_type": subject_type},
            "family": family,
            "predicate": predicate if re.match(r"^[a-z][a-z0-9_]*$", predicate) else slug(predicate),
            "value": value,
            "value_type": value_type,
            "normalized_value": normalize(
                value, value_type, unit=unit, base_url=document.get("final_url") or document["url"]
            ),
            "unit": unit,
            "language": language,
            "fact_kind": "observed",
            "verification_status": "unverified",
            "valid_from": valid_from if valid_from and _DATE.match(valid_from) else None,
            "valid_to": valid_to if valid_to and _DATE.match(valid_to) else None,
            "evidence": [
                {
                    "document_id": document["document_id"],
                    "source_id": document["source_id"],
                    "chunk_id": chunk_id,
                    "quote": quote[:2000],
                    "start_offset": offsets[0] if offsets else None,
                    "end_offset": offsets[1] if offsets else None,
                    "heading_path": heading_path or [],
                    "quote_verified": offsets is not None,
                }
            ],
            "provenance": [
                {
                    "source_id": document["source_id"],
                    "document_id": document["document_id"],
                    "extraction_method": method,
                    "collected_at": document["retrieved_at"],
                    "published_at": None,
                    "canonical_url": document.get("final_url") or document["url"],
                    "agent_prompt_version": self.prompt_version if method == "llm" else None,
                }
            ],
            "inference": None,
            "user_input": None,
            "confidence": None,
            "relevance": None,
            "contradiction_group_id": None,
            "duplicate_of": None,
            "corroborated_by": [],
            "sensitivity": sensitivity,
            "notes": notes or [],
        }
        return fact

    def from_llm(
        self,
        item: dict[str, Any],
        *,
        document: dict[str, Any],
        chunk: dict[str, Any],
    ) -> dict[str, Any] | None:
        """Fait LLM → knowledge-fact si la citation est retrouvée dans le chunk ; sinon None (rejet)."""
        offsets = find_quote(item["quote"], chunk["text"])
        if offsets is None:
            return None
        start = chunk["start"] + offsets[0]
        fact = self.observed(
            document=document,
            family=item["family"],
            predicate=item["predicate"],
            value=item["value_text"],
            value_type=item["value_type"],
            quote=chunk["text"][offsets[0] : offsets[1]],
            offsets=(start, chunk["start"] + offsets[1]),
            method="llm",
            chunk_id=chunk["chunk_id"],
            heading_path=chunk.get("heading_path") or [],
            subject_label=item.get("subject_label") or None,
            subject_type=item.get("subject_type") or "target_entity",
            language=item.get("language"),
            unit=item.get("unit"),
            valid_from=item.get("valid_from"),
            valid_to=item.get("valid_to"),
            sensitivity=item.get("sensitivity") or "unknown",
        )
        return fact if not validate("knowledge-fact", fact) else None
