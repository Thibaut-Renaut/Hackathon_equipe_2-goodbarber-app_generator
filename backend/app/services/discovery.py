"""SourceDiscoveryService — version minimale P04 : la seule source est l'URL fournie par l'utilisateur.

P05 ajoute la recherche multi-fournisseurs (Exa, Tavily, Firecrawl Search), l'open data et la qualification
par
l'agent `source_qualifier`. La forme de l'artefact `source-registry` ne change pas.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

from app.contracts.schema_registry import schema_version
from app.core.errors import AppError, ErrorCode
from app.core.ids import new_id
from app.services.intake import now_iso


def registry_domain(url: str) -> str:
    return (urlsplit(url).hostname or "").lower().removeprefix("www.")


def minimal_registry(project_id: str, intake: dict[str, Any]) -> dict[str, Any]:
    urls = intake.get("urls") or []
    if not urls:
        raise AppError(
            ErrorCode.not_found,
            "P04 : une URL de site officiel est nécessaire (découverte par recherche : P05)",
        )
    url = urls[0]
    name = intake.get("entity_name") or registry_domain(url)
    source = {
        "source_id": new_id("src"),
        "url": url,
        "alternate_urls": [],
        "canonical_url": None,
        "domain": registry_domain(url),
        "display_name": intake.get("entity_name"),
        "source_type": "official_website",
        "discovery_method": "user_input",
        "discovery_query": None,
        "officiality": "confirmed_official",
        "officiality_evidence": "URL fournie par l'utilisateur dans l'intake",
        "status": "qualified",
        "relevance": 1.0,
        "relevance_reason": "Site officiel désigné par l'utilisateur",
        "entity_match_confidence": 1.0,
        "crawl_priority": 1,
        "access_limitations": [],
        "open_data": None,
        "last_seen_at": None,
        "notes": ["P04 : découverte limitée à l'URL de l'utilisateur (recherche multi-fournisseurs en P05)."],
    }
    return {
        "schema_version": schema_version("source-registry"),
        "project_id": project_id,
        "entity_resolution": {
            # L'utilisateur a désigné l'organisation et son site : résolution « probable » (aucune
            # vérification
            # croisée en P04 ; P05 la confirme par les liens sortants et la recherche).
            "status": "probable",
            "primary_name": name,
            "aliases": [],
            "homonyms": [],
        },
        "sources": [source],
        "coverage": {
            "discovered": 1,
            "qualified": 1,
            "rejected": 0,
            "crawled": 0,
            "failed": 0,
            "blocked": 0,
            "queries_run": 0,
            "source_types_missing": ["social_profile", "directory", "press", "open_data"],
            "next_suggested_queries": [],
        },
    }


def with_crawl_status(registry: dict[str, Any], source_id: str, status: str, when: str | None = None) -> dict:
    """Nouvelle version du registre après la collecte (statut de la source + compteurs du Coverage Ledger)."""
    updated = {**registry, "sources": []}
    for source in registry["sources"]:
        source = dict(source)
        if source["source_id"] == source_id:
            source["status"] = status
            source["last_seen_at"] = when or now_iso()
        updated["sources"].append(source)
    statuses = [s["status"] for s in updated["sources"]]
    updated["coverage"] = {
        **registry["coverage"],
        "crawled": sum(s in ("crawled", "partially_crawled") for s in statuses),
        "failed": statuses.count("failed"),
        "blocked": statuses.count("blocked"),
    }
    return updated
