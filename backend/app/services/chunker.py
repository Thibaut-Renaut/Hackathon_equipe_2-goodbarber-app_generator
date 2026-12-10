"""Chunker — version minimale P04 : UN chunk par page (début du Markdown, coupé sur une fin de paragraphe).

Identifiant stable `chk_<hash(document_id:offset)>` ; offsets dans le Markdown stocké ; heading_path = premier
titre Markdown du chunk (repère de lecture). P06 découpe tout le document par titres puis
paragraphes/listes/tableaux, avec le vrai chemin de titres.
"""

from __future__ import annotations

import hashlib
import re
from typing import Any

_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$", re.M)


def chunk_id(document_id: str, start: int) -> str:
    return "chk_" + hashlib.sha1(f"{document_id}:{start}".encode()).hexdigest()[:20]


def first_chunk(document_id: str, markdown: str, max_chars: int) -> dict[str, Any] | None:
    text = markdown.strip("\n")
    if not text.strip():
        return None
    offset = markdown.find(text[:50]) if text else 0
    if len(text) > max_chars:
        cut = text.rfind("\n\n", 0, max_chars)
        text = text[: cut if cut > max_chars // 2 else max_chars]
    headings = [m.group(2).strip() for m in _HEADING.finditer(text)][:1]
    return {
        "chunk_id": chunk_id(document_id, max(offset, 0)),
        "document_id": document_id,
        "start": max(offset, 0),
        "end": max(offset, 0) + len(text),
        "text": text,
        "heading_path": headings,
        "truncated": len(markdown.strip("\n")) > len(text),
    }
