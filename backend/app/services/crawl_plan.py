"""CrawlPlanner — priorisation DÉTERMINISTE des pages du site officiel (P05).

Entrée : URL d'accueil + liens du `map` Firecrawl. Sortie : pages retenues (score, raison) et pages écartées
(motif pour chacune). Règles dans config/crawl.json : accueil d'abord, puis mots-clés d'URL/titre
(poids le plus fort retenu), pénalités (mentions légales, cookies, pagination), doublons de langue écartés ;
même domaine seulement ; fichiers non HTML et pages techniques exclus ;
dédoublonnage (www, / final, utm_*). Aucune IA.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit, urlunsplit

from app.core.config import get_settings
from app.services.search_fusion import normalize_url


def registry_domain(url: str) -> str:
    return (urlsplit(url).hostname or "").lower().removeprefix("www.")


@dataclass(frozen=True)
class PlannedPage:
    url: str
    score: float
    reason: str
    title: str | None = None


def _ascii(text: str) -> str:
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()


def normalize_page_url(url: str) -> str:
    parts = urlsplit(url.strip())
    path = re.sub(r"/{2,}", "/", parts.path or "/")
    if path != "/" and path.endswith("/"):
        path = path[:-1]
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), path, parts.query, ""))


class CrawlPlanner:
    def __init__(self, rules: dict[str, Any] | None = None) -> None:
        self.rules = rules or get_settings().config["crawl"]

    def _excluded(self, url: str) -> str | None:
        lowered = url.lower()
        path = urlsplit(lowered).path
        for ext in self.rules["excluded_extensions"]:
            if path.endswith(ext):
                return f"fichier non HTML ({ext})"
        for keyword in self.rules["excluded_path_keywords"]:
            if keyword in lowered:
                return f"page technique ({keyword})"
        return None

    def _language_duplicate(self, url: str, home_url: str) -> str | None:
        """/en/…, /it/… quand l'accueil n'a pas ce préfixe : même contenu dans une autre langue."""
        prefixes = self.rules.get("language_prefixes") or []
        first = (urlsplit(url).path.strip("/").split("/") or [""])[0].lower()
        home_first = (urlsplit(home_url).path.strip("/").split("/") or [""])[0].lower()
        if first in prefixes and first != home_first:
            return f"doublon de langue (/{first}/)"
        return None

    def _score(self, url: str, title: str | None) -> tuple[float, str]:
        parts = urlsplit(url)
        haystack = _ascii(parts.path + ("?" + parts.query if parts.query else "") + " " + (title or ""))
        haystack = haystack.replace(" ", "-")
        penalty = self.rules.get("penalty_keywords") or {}
        hit = next((k for k in penalty.get("keywords", []) if k in haystack), None)
        if hit:
            return penalty["score"], f"page pénalisée (« {hit} »)"
        best, reason = self.rules["default_score"], "page du site sans mot-clé prioritaire"
        for rule in self.rules["priority_keywords"]:
            hit = next((k for k in rule["keywords"] if k in haystack), None)
            if hit and rule["weight"] > best:
                best, reason = rule["weight"], f"mot-clé « {hit} »"
        return best, reason

    def plan(
        self, home_url: str, links: list[dict[str, Any]], max_pages: int | None = None
    ) -> tuple[list[PlannedPage], list[dict[str, str]]]:
        """Retourne (pages retenues triées, pages écartées avec motif)."""
        limit = max_pages or self.rules["max_pages_minimal"]
        domain = registry_domain(home_url)
        home = normalize_page_url(home_url)
        candidates: dict[str, PlannedPage] = {
            normalize_url(home): PlannedPage(home, self.rules["home_score"], "page d'accueil (URL fournie)")
        }
        skipped: list[dict[str, str]] = []
        for link in links:
            raw = link.get("url") or ""
            if not raw.startswith(("http://", "https://")):
                continue
            url = normalize_page_url(raw)
            key = normalize_url(url)  # www, / final, utm_* : une seule page
            if key in candidates:
                continue
            if registry_domain(url) != domain:
                skipped.append({"url": url, "reason": "hors du domaine du site officiel"})
                continue
            if reason := self._excluded(url) or self._language_duplicate(url, home):
                skipped.append({"url": url, "reason": reason})
                continue
            score, why = self._score(url, link.get("title"))
            candidates[key] = PlannedPage(url, score, why, link.get("title"))
        ordered = sorted(candidates.values(), key=lambda p: (-p.score, len(p.url), p.url))
        kept, rest = ordered[:limit], ordered[limit:]
        skipped.extend({"url": p.url, "reason": f"au-delà de la limite de {limit} pages"} for p in rest)
        return kept, skipped
