"""Chunker (P06) : découpe structurelle du Markdown d'un document en chunks ≤ `max_chunk_chars`.

1. Sections par titres Markdown (le chemin de titres `heading_path` suit la hiérarchie #, ##, ###…).
2. Une section trop longue est coupée sur ses blocs (paragraphes, listes, tableaux séparés par une ligne
   vide) ; un bloc seul trop long est coupé à la taille max (sur une fin de ligne si possible).
3. Sections courtes regroupées tant que la taille max n'est pas atteinte (moins d'appels LLM).
Identifiant stable `chk_<hash(document_id:offset)>` ; offsets [start, end[ dans le Markdown stocké
(le texte du chunk est EXACTEMENT markdown[start:end] : citations vérifiables, preuve retrouvable).
"""

from __future__ import annotations

import hashlib
import re
from typing import Any

_HEADING = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$", re.M)
_BLOCK_GAP = re.compile(r"\n[ \t]*\n")


def chunk_id(document_id: str, start: int) -> str:
    return "chk_" + hashlib.sha1(f"{document_id}:{start}".encode()).hexdigest()[:20]


def _sections(markdown: str) -> list[tuple[int, int, list[str]]]:
    """(start, end, heading_path) par section ; le texte avant le premier titre est une section sans titre."""
    marks = list(_HEADING.finditer(markdown))
    sections: list[tuple[int, int, list[str]]] = []
    if not marks or marks[0].start() > 0:
        sections.append((0, marks[0].start() if marks else len(markdown), []))
    stack: list[tuple[int, str]] = []
    for i, mark in enumerate(marks):
        level, title = len(mark.group(1)), mark.group(2).strip()
        while stack and stack[-1][0] >= level:
            stack.pop()
        stack.append((level, title))
        end = marks[i + 1].start() if i + 1 < len(marks) else len(markdown)
        sections.append((mark.start(), end, [t for _, t in stack]))
    return sections


def _split_long(markdown: str, start: int, end: int, max_chars: int) -> list[tuple[int, int]]:
    """Coupe [start, end[ sur les blocs, puis sur les lignes, jamais au-delà de max_chars."""
    pieces: list[tuple[int, int]] = []
    cursor = start
    while end - cursor > max_chars:
        window = markdown[cursor : cursor + max_chars]
        gaps = [m.end() for m in _BLOCK_GAP.finditer(window)]
        cut = gaps[-1] if gaps and gaps[-1] > max_chars // 3 else window.rfind("\n") + 1
        if cut <= max_chars // 3:
            cut = max_chars
        pieces.append((cursor, cursor + cut))
        cursor += cut
    pieces.append((cursor, end))
    return pieces


def chunk_markdown(document_id: str, markdown: str, max_chars: int) -> list[dict[str, Any]]:
    """Tous les chunks du document, dans l'ordre ; chunks vides (blancs seulement) ignorés."""
    pieces: list[tuple[int, int, list[str]]] = []
    for start, end, path in _sections(markdown):
        for a, b in _split_long(markdown, start, end, max_chars):
            pieces.append((a, b, path))
    merged: list[tuple[int, int, list[str]]] = []
    for a, b, path in pieces:  # regroupe les sections contiguës courtes
        if merged and b - merged[-1][0] <= max_chars and merged[-1][1] == a:
            prev = merged[-1][2]
            common = [x for x, y in zip(prev, path, strict=False) if x == y]
            if prev == path or not prev:
                merged[-1] = (merged[-1][0], b, path)
                continue
            if merged[-1][1] - merged[-1][0] < max_chars // 4:  # petite section : chemin commun
                merged[-1] = (merged[-1][0], b, common)
                continue
            merged.append((a, b, path))
        else:
            merged.append((a, b, path))
    chunks = []
    for a, b, path in merged:
        text = markdown[a:b]
        lead = len(text) - len(text.lstrip())
        text = text.strip()
        if not text:
            continue
        start = a + lead
        chunks.append(
            {
                "chunk_id": chunk_id(document_id, start),
                "document_id": document_id,
                "start": start,
                "end": start + len(text),
                "text": text,
                "heading_path": path,
                "truncated": False,
            }
        )
    return chunks


def first_chunk(document_id: str, markdown: str, max_chars: int) -> dict[str, Any] | None:
    """Compatibilité P04 : premier chunk du document."""
    chunks = chunk_markdown(document_id, markdown, max_chars)
    return chunks[0] if chunks else None


def interleave(per_document: list[list[dict[str, Any]]], limit: int) -> tuple[list[Any], list[Any]]:
    """Ordre de traitement sous budget : 1er chunk de chaque document, puis 2e… (couverture large d'abord).
    Retourne (retenus, mis de côté)."""
    order: list[Any] = []
    depth = 0
    while any(depth < len(chunks) for chunks in per_document):
        order += [chunks[depth] for chunks in per_document if depth < len(chunks)]
        depth += 1
    return order[:limit], order[limit:]
