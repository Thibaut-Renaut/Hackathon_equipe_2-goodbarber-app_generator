"""Fusion des résultats Exa / Tavily / Firecrawl Search.

Même page trouvée par plusieurs fournisseurs = un seul résultat qui garde TOUS les fournisseurs et requêtes
(traçabilité + mesure de la contribution de chaque fournisseur dans le rapport).
"""

from __future__ import annotations

import contextlib
from collections import Counter
from dataclasses import dataclass, field
from urllib.parse import parse_qsl, quote, urlencode, urlsplit, urlunsplit

from app.providers.base import SearchHit

# hl, _t, _r : langue d'affichage / partage (Instagram, TikTok) — même page
_TRACKING_PARAMS = {
    "gclid",
    "fbclid",
    "msclkid",
    "mc_cid",
    "mc_eid",
    "ref",
    "ref_src",
    "igshid",
    "_ga",
    "hl",
    "_t",
    "_r",
}


def to_uri(url: str) -> str:
    """IRI → URI : accents et espaces encodés (%C3%A2…), hôte en IDNA. Les résultats de recherche contiennent
    souvent des URL accentuées (ex. linkedin.com/company/pâtisserie-…), refusées par le format `uri`."""
    parts = urlsplit(url.strip())
    host = parts.hostname or ""
    with contextlib.suppress(UnicodeError):
        host = host.encode("idna").decode("ascii")
    netloc = host + (f":{parts.port}" if parts.port else "")
    return urlunsplit(
        (
            parts.scheme,
            netloc,
            quote(parts.path, safe="/%:@!$&'()*+,;=-._~"),
            quote(parts.query, safe="=&%:@!$'()*+,;/?-._~"),
            "",
        )
    )


def normalize_url(url: str) -> str:
    """Clé de dédoublonnage : https, hôte sans www, sans fragment, sans paramètres de suivi, sans / final."""
    parts = urlsplit(url.strip())
    host = (parts.hostname or "").lower().removeprefix("www.")
    if parts.port and parts.port not in (80, 443):
        host = f"{host}:{parts.port}"
    path = parts.path.rstrip("/") or "/"
    query = urlencode(
        sorted(
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if not k.lower().startswith("utm_") and k.lower() not in _TRACKING_PARAMS
        )
    )
    return urlunsplit(("https", host, path, query, ""))


@dataclass
class MergedHit:
    url: str  # URL normalisée
    alternate_urls: list[str] = field(default_factory=list)
    providers: list[str] = field(default_factory=list)
    queries: list[str] = field(default_factory=list)
    best_title: str | None = None
    best_snippet: str | None = None
    best_rank: int | None = None
    published_at: str | None = None
    hits: list[SearchHit] = field(default_factory=list, repr=False)


class SearchFusion:
    def merge(self, hits: list[SearchHit]) -> list[MergedHit]:
        merged: dict[str, MergedHit] = {}
        for hit in hits:
            key = normalize_url(hit.url)
            item = merged.setdefault(key, MergedHit(url=key))
            item.hits.append(hit)
            if hit.url not in item.alternate_urls:
                item.alternate_urls.append(hit.url)
            if hit.provider not in item.providers:
                item.providers.append(hit.provider)
            if hit.query not in item.queries:
                item.queries.append(hit.query)
            item.best_title = item.best_title or hit.title
            if hit.snippet and len(hit.snippet) > len(item.best_snippet or ""):
                item.best_snippet = hit.snippet
            item.best_rank = hit.rank if item.best_rank is None else min(item.best_rank, hit.rank)
            item.published_at = item.published_at or hit.published_at
        # Les pages trouvées par plusieurs fournisseurs d'abord, puis par meilleur rang.
        return sorted(merged.values(), key=lambda m: (-len(m.providers), m.best_rank or 10_000))

    @staticmethod
    def provider_contribution(merged: list[MergedHit]) -> dict[str, dict[str, int]]:
        """Par fournisseur : pages trouvées au total et pages trouvées par lui SEUL (apport unique)."""
        total: Counter[str] = Counter()
        unique: Counter[str] = Counter()
        for item in merged:
            for provider in item.providers:
                total[provider] += 1
            if len(item.providers) == 1:
                unique[item.providers[0]] += 1
        return {p: {"found": total[p], "unique": unique[p]} for p in sorted(total)}
