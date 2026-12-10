"""SourceDiscoveryService (P05) : sources utilisateur + recherche multi-fournisseurs + liens sortants du site.

1. Requêtes Exa et Tavily (quotas `discovery.max_queries_per_provider` du profil), lancées en parallèle ;
   Firecrawl Search en secours si un fournisseur échoue entièrement.
2. Fusion par URL normalisée (`SearchFusion`) : chaque candidat garde fournisseurs et requêtes ;
   la contribution unique de chaque fournisseur est mesurée.
3. Liens sortants de l'accueil officiel vers réseaux / annuaires / avis (`config/crawl.json`) :
   `link_from_official_site`, preuve = page et lien.
4. Qualification par l'agent `source_qualifier` (candidats numérotés ; il ne crée aucune URL), puis règles
   d'officialité appliquées ICI : `confirmed_official` seulement pour le domaine fourni par l'utilisateur ;
   `likely_official` seulement avec une preuve (lien depuis le site officiel). Rejets conservés avec motif.
Les titres et extraits de recherche sont des données non fiables (jamais des instructions).
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

from app.contracts.schema_registry import schema_version
from app.core.errors import AppError
from app.core.ids import new_id
from app.providers.base import ProviderCallContext, SearchHit
from app.services.intake import now_iso
from app.services.search_fusion import MergedHit, SearchFusion, normalize_url, to_uri

ENGINE_DOMAINS = ("exa.ai", "tavily.com", "firecrawl.dev")
KEPT_STATUSES = ("qualified", "queued", "crawled", "partially_crawled", "failed", "blocked")
WANTED_TYPES = {
    "social_profile": ("social_profile",),
    "directory": ("directory", "review_platform", "booking_platform", "marketplace"),
    "press": ("press",),
    "open_data": ("open_data",),
}


def registry_domain(url: str) -> str:
    return (urlsplit(url).hostname or "").lower().removeprefix("www.")


def is_excluded(url: str, excluded: list[str] | tuple[str, ...]) -> bool:
    host = registry_domain(url)
    return any(host == d or host.endswith("." + d) for d in excluded)


def name_key(text: str) -> str:
    """« Corsica Ferries » → « corsicaferries » : comparaison nom ↔ domaine sans accents ni séparateurs."""
    import re
    import unicodedata

    value = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", value)


@dataclass
class Query:
    provider: str  # exa | tavily | firecrawl_search
    text: str
    kind: str = "search"  # search | related | news
    category: str | None = None


@dataclass
class Candidate:
    candidate_id: str
    url: str
    domain: str
    discovery_method: str
    providers: list[str] = field(default_factory=list)
    queries: list[str] = field(default_factory=list)
    title: str | None = None
    snippet: str | None = None
    alternate_urls: list[str] = field(default_factory=list)
    evidence: str | None = None  # preuve d'officialité (lien depuis le site officiel)
    platform_type: str | None = None


@dataclass
class SearchOutcome:
    merged: list[MergedHit]
    queries_run: int
    contribution: dict[str, dict[str, int]]
    errors: list[AppError] = field(default_factory=list)
    log: list[dict[str, Any]] = field(default_factory=list)


def build_queries(intake: dict[str, Any], quotas: dict[str, int], related: bool) -> list[Query]:
    name = intake.get("entity_name") or registry_domain((intake.get("urls") or [""])[0])
    where = (intake.get("location_hint") or "").strip()
    named_where = f"{name} {where}".strip()
    exa = [
        Query("exa", f"site officiel de {named_where}", category="company"),
        Query("exa", named_where, category="news"),
        Query("exa", intake.get("description") or named_where, kind="related"),
        Query("exa", f"{named_where} avis clients"),
    ]
    if not related:
        exa = [q for q in exa if q.kind != "related"]
    tavily = [
        Query("tavily", f'"{name}"'),
        Query("tavily", named_where),
        Query("tavily", f"{name} instagram OR facebook"),
        Query("tavily", f"{name} avis"),
        Query("tavily", f"{name} actualités", kind="news"),
    ]
    return exa[: quotas.get("exa", 0)] + tavily[: quotas.get("tavily", 0)]


class SourceDiscovery:
    def __init__(
        self,
        *,
        searchers: dict[str, Any],
        limits: dict[str, Any],
        platforms: dict[str, list[str]],
        max_results: int = 5,
        excluded: list[str] | None = None,
    ) -> None:
        self.searchers = searchers
        self.limits = limits
        self.platforms = platforms
        self.max_results = max_results
        # pages des moteurs eux-mêmes (fiches « knowledge » Tavily, pages Exa) : jamais des sources
        self.excluded = [d.lower().removeprefix("www.") for d in (excluded or [])] + list(ENGINE_DOMAINS)

    async def _run(self, query: Query, official_url: str, ctx: ProviderCallContext) -> list[SearchHit]:
        provider = self.searchers[query.provider]
        exclude = self.excluded or None  # exclusion côté fournisseur : le quota sert aux autres résultats
        if query.provider == "exa":
            if query.kind == "related":
                return await provider.search_related(
                    official_url, query.text, max_results=self.max_results, ctx=ctx
                )
            return await provider.search(
                query.text,
                max_results=self.max_results,
                ctx=ctx,
                category=query.category,
                exclude_domains=exclude,
            )
        if query.provider == "tavily":
            topic = "news" if query.kind == "news" else "general"
            return await provider.search(
                query.text, max_results=self.max_results, ctx=ctx, topic=topic, exclude_domains=exclude
            )
        return await provider.search(query.text, max_results=self.max_results, ctx=ctx)

    async def search(
        self, intake: dict[str, Any], official_url: str, ctx: ProviderCallContext
    ) -> SearchOutcome:
        quotas = dict(self.limits["max_queries_per_provider"])
        related = bool(official_url) and self.limits.get("exa_related_search", True)  # « similaire à » : URL
        queries = [q for q in build_queries(intake, quotas, related) if q.provider in self.searchers]
        results = await asyncio.gather(
            *(self._run(q, official_url, ctx) for q in queries), return_exceptions=True
        )
        hits: list[SearchHit] = []
        errors: list[AppError] = []
        log: list[dict[str, Any]] = []
        failed_by_provider: dict[str, int] = {}
        for query, result in zip(queries, results, strict=True):
            if isinstance(result, AppError):
                errors.append(result)
                failed_by_provider[query.provider] = failed_by_provider.get(query.provider, 0) + 1
                log.append({"provider": query.provider, "query": query.text, "error": result.code.value})
                continue
            if isinstance(result, BaseException):
                raise result
            kept = [h for h in result if not is_excluded(h.url, self.excluded)]
            hits.extend(kept)
            log.append(
                {
                    "provider": query.provider,
                    "query": query.text,
                    "hits": len(kept),
                    "excluded": len(result) - len(kept),
                }
            )
        queries_run = len(queries)
        totals = {p: sum(q.provider == p for q in queries) for p in {q.provider for q in queries}}
        wiped = [p for p, n in totals.items() if failed_by_provider.get(p) == n]
        fallback = self.searchers.get("firecrawl_search")
        if wiped and fallback is not None:  # secours : un fournisseur entier en échec
            name = intake.get("entity_name") or registry_domain(official_url)
            texts = [f"{name} {intake.get('location_hint') or ''}".strip(), f"{name} avis"]
            for text in texts[: quotas.get("firecrawl_search", 0)]:
                queries_run += 1
                try:
                    found = await fallback.search(text, max_results=self.max_results, ctx=ctx)
                    found = [h for h in found if not is_excluded(h.url, self.excluded)]
                    hits.extend(found)
                    log.append({"provider": "firecrawl_search", "query": text, "hits": len(found)})
                except AppError as exc:
                    errors.append(exc)
                    log.append({"provider": "firecrawl_search", "query": text, "error": exc.code.value})
        merged = SearchFusion().merge(hits)
        return SearchOutcome(merged, queries_run, SearchFusion.provider_contribution(merged), errors, log)

    def platform_type(self, url: str) -> str | None:
        lowered = url.lower()
        host = registry_domain(url)
        for source_type, domains in self.platforms.items():
            for domain in domains:
                if "/" in domain:
                    if domain in lowered:
                        return source_type
                elif host == domain or host.endswith("." + domain):
                    return source_type
        return None

    def outbound(self, official_url: str, links: list[str]) -> list[tuple[str, str]]:
        """(url, type) des liens de l'accueil officiel vers une plateforme connue (réseau, annuaire, avis)."""
        official = registry_domain(official_url)
        seen: set[str] = set()
        found: list[tuple[str, str]] = []
        for link in links:
            if not link.startswith(("http://", "https://")) or registry_domain(link) == official:
                continue
            if is_excluded(link, self.excluded):
                continue
            kind = self.platform_type(link)
            key = normalize_url(link)
            if kind and key not in seen:
                seen.add(key)
                found.append((link, kind))
        return found

    def candidates(
        self,
        official_url: str,
        merged: list[MergedHit],
        outbound: list[tuple[str, str]],
        max_candidates: int,
    ) -> list[Candidate]:
        official = registry_domain(official_url)
        result: list[Candidate] = []
        index: dict[str, Candidate] = {}
        for url, kind in outbound:
            cand = Candidate(
                candidate_id=f"c{len(result) + 1}",
                url=to_uri(url),
                domain=registry_domain(url),
                discovery_method="link_from_official_site",
                evidence=f"lien présent sur l'accueil du site officiel {official_url}",
                platform_type=kind,
            )
            result.append(cand)
            index[normalize_url(url)] = cand
        for item in merged:
            if official and registry_domain(item.url) == official:
                continue  # pages du site officiel : couvertes par le crawl
            if is_excluded(item.url, self.excluded):
                continue
            existing = index.get(item.url)
            if existing is not None:  # trouvé aussi par la recherche : on garde la preuve du lien
                existing.providers = list(item.providers)
                existing.queries = list(item.queries)
                existing.title, existing.snippet = item.best_title, item.best_snippet
                continue
            if len(result) >= max_candidates:
                break
            url = to_uri(item.alternate_urls[0] if item.alternate_urls else item.url)
            cand = Candidate(
                candidate_id=f"c{len(result) + 1}",
                url=url,
                domain=registry_domain(url),
                discovery_method=item.providers[0],
                providers=list(item.providers),
                queries=list(item.queries),
                title=item.best_title,
                snippet=item.best_snippet,
                alternate_urls=[to_uri(u) for u in item.alternate_urls if to_uri(u) != url],
                platform_type=self.platform_type(url),
            )
            result.append(cand)
            index[item.url] = cand
        return result


def candidates_table(candidates: list[Candidate]) -> str:
    lines = []
    for c in candidates:
        snippet = (c.snippet or "").replace("\n", " ")[:300]
        lines.append(
            f"{c.candidate_id} | {','.join(c.providers) or c.discovery_method} | "
            f"{(c.queries or ['—'])[0][:80]} | {c.url} | {(c.title or '')[:120]} | {snippet}"
        )
    return "\n".join(lines)


def check_qualification(data: dict[str, Any], known_ids: set[str]) -> list[str]:
    errors = []
    for item in data.get("candidates", []):
        if item["candidate_id"] not in known_ids:
            errors.append(f"candidate_id inconnu : {item['candidate_id']} (ne pas inventer de candidat)")
        for key in ("relevance", "entity_match_confidence"):
            if not 0 <= item[key] <= 1:
                errors.append(f"{item['candidate_id']} : {key} hors de [0, 1]")
    return errors


def _official_source(intake: dict[str, Any]) -> dict[str, Any]:
    url = intake["urls"][0]
    return {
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
        "notes": [],
    }


def _official_from_search(
    intake: dict[str, Any], candidates: list[Candidate], verdicts: dict[str, dict[str, Any]]
) -> str | None:
    """Sans URL fournie : candidat désigné `official_website` par la qualification ET dont le domaine
    contient le nom de l'entité (règle déterministe : le LLM seul ne suffit pas). Le plus pertinent gagne."""
    key = name_key(intake.get("entity_name") or "")
    if len(key) < 3:
        return None
    best: tuple[float, str] | None = None
    for cand in candidates:
        verdict = verdicts.get(cand.candidate_id)
        if not verdict or verdict["source_type"] != "official_website" or verdict["decision"] != "keep":
            continue
        if cand.platform_type or key not in name_key(cand.domain.rsplit(".", 1)[0]):
            continue
        if best is None or verdict["relevance"] > best[0]:
            best = (verdict["relevance"], cand.candidate_id)
    return best[1] if best else None


def build_registry(
    project_id: str,
    intake: dict[str, Any],
    *,
    candidates: list[Candidate],
    qualification: dict[str, Any] | None,
    open_data_sources: list[dict[str, Any]],
    queries_run: int,
    min_relevance: float,
    max_sources: int,
) -> tuple[dict[str, Any], list[str]]:
    """Registre des sources + avertissements. Les règles d'officialité sont appliquées ici, pas par le LLM."""
    urls = intake.get("urls") or []
    warnings: list[str] = []
    verdicts = {c["candidate_id"]: c for c in (qualification or {}).get("candidates", [])}
    sources: list[dict[str, Any]] = []
    official_domain = ""
    promoted: str | None = None
    if urls:
        sources.append(_official_source(intake))
        official_domain = sources[0]["domain"]
    else:
        promoted = _official_from_search(intake, candidates, verdicts)
        if promoted is None:
            warnings.append("Aucun site officiel fourni ni identifié : collecte des seules sources tierces")
        else:
            official_domain = next(c.domain for c in candidates if c.candidate_id == promoted)
    user_domains = {registry_domain(u) for u in urls}
    for cand in candidates:
        verdict = verdicts.get(cand.candidate_id)
        source = {
            "source_id": new_id("src"),
            "url": cand.url,
            "alternate_urls": cand.alternate_urls,
            "canonical_url": None,
            "domain": cand.domain,
            "display_name": (cand.title or "")[:200] or None,
            "source_type": cand.platform_type or "other",
            "discovery_method": cand.discovery_method,
            "discovery_query": cand.queries[0] if cand.queries else None,
            "officiality": "unknown",
            "officiality_evidence": cand.evidence,
            "status": "discovered",
            "relevance": 0.0,
            "relevance_reason": "non qualifiée (agent de qualification indisponible)",
            "entity_match_confidence": 0.0,
            "crawl_priority": None,
            "access_limitations": [],
            "open_data": None,
            "last_seen_at": None,
            "notes": [f"fournisseurs : {', '.join(cand.providers)}"] if cand.providers else [],
        }
        if verdict is not None:
            officiality = verdict["officiality"]
            if officiality == "confirmed_official" and cand.domain not in user_domains | {official_domain}:
                officiality = "likely_official" if cand.evidence else "unknown"
                source["notes"].append("« officiel confirmé » refusé : preuve requise (domaine fourni)")
            if officiality == "likely_official" and not cand.evidence:
                officiality = "unknown"
                source["notes"].append("« probablement officiel » refusé : aucun lien du site officiel")
            keep = verdict["decision"] == "keep" and verdict["relevance"] >= min_relevance
            source_type = verdict["source_type"]
            if (
                source_type == "official_website"
                and cand.candidate_id != promoted
                and (promoted or cand.domain != official_domain)
            ):
                source_type = cand.platform_type or "other"
            if (
                source_type == "open_data"
            ):  # réservé aux jeux lus par l'API du portail (objet open_data requis)
                source_type = "public_registry" if cand.domain.endswith(".gouv.fr") else "other"
                source["notes"].append("page web d'open data : jeu non lu par l'API du portail")
            if keep or verdict["decision"] == "reject":
                reason = verdict["relevance_reason"][:500]
            else:
                reason = f"pertinence {verdict['relevance']:.2f} < seuil {min_relevance}"
            source.update(
                {
                    "source_type": source_type,
                    "officiality": officiality,
                    "officiality_evidence": cand.evidence
                    if officiality in ("confirmed_official", "likely_official")
                    else (verdict.get("officiality_evidence") or cand.evidence),
                    "status": "qualified" if keep else "rejected",
                    "relevance": round(float(verdict["relevance"]), 3),
                    "relevance_reason": reason,
                    "entity_match_confidence": round(float(verdict["entity_match_confidence"]), 3),
                    "crawl_priority": verdict["crawl_priority"] if keep else None,
                }
            )
            if cand.candidate_id == promoted:  # site officiel trouvé par la recherche (pas d'URL fournie)
                source.update(
                    {
                        "source_type": "official_website",
                        "officiality": "likely_official",
                        "officiality_evidence": "aucune URL fournie : domaine correspondant au nom de "
                        f"l'entité ({cand.domain}), désigné site officiel par la qualification",
                        "status": "qualified",
                        "crawl_priority": 1,
                    }
                )
        elif cand.evidence:  # lien depuis le site officiel, sans verdict : preuve suffisante pour le garder
            source.update(
                {
                    "officiality": "likely_official",
                    "status": "qualified",
                    "relevance": 0.6,
                    "relevance_reason": "lien publié par le site officiel",
                    "entity_match_confidence": 0.8,
                    "crawl_priority": 5,
                }
            )
        if promoted and cand.candidate_id != promoted and cand.domain == official_domain:
            source.update(  # autre page du site officiel trouvé par la recherche : couverte par son crawl
                {
                    "source_type": "official_website",
                    "status": "rejected",
                    "crawl_priority": None,
                    "relevance_reason": "page du site officiel : couverte par le crawl du site",
                }
            )
        sources.append(source)
    sources.extend(open_data_sources)
    kept = [s for s in sources if s["status"] in KEPT_STATUSES]
    if len(kept) > max_sources:  # au-delà du plafond du profil : les moins pertinentes sont mises de côté
        others = [s for s in kept if s["source_type"] != "official_website"]
        for source in sorted(others, key=lambda s: s["relevance"])[: len(kept) - max_sources]:
            source["status"] = "rejected"
            source["notes"].append(f"au-delà du plafond de {max_sources} sources du profil")
        warnings.append(f"plafond de {max_sources} sources atteint")
    entity = (qualification or {}).get("entity") or {}
    homonyms = []
    by_id = {c.candidate_id: c for c in candidates}
    for h in entity.get("homonyms", []):
        cand = by_id.get(h.get("candidate_id") or "")
        homonyms.append({"label": h["label"], "url": cand.url if cand else None, "reason": h["reason"]})
    kept_types = {s["source_type"] for s in sources if s["status"] in KEPT_STATUSES}
    missing = [name for name, types in WANTED_TYPES.items() if not kept_types & set(types)]
    registry = {
        "schema_version": schema_version("source-registry"),
        "project_id": project_id,
        "entity_resolution": {
            "status": entity.get("status") or "probable",
            "primary_name": entity.get("primary_name")
            or intake.get("entity_name")
            or official_domain
            or "inconnu",
            "aliases": entity.get("aliases") or [],
            "homonyms": homonyms,
        },
        "sources": sources,
        "coverage": {},
    }
    registry["coverage"] = coverage(
        registry,
        queries_run=queries_run,
        missing=missing,
        suggested=((qualification or {}).get("next_suggested_queries") or [])[:5],
    )
    return registry, warnings


def coverage(
    registry: dict[str, Any], *, queries_run: int, missing: list[str], suggested: list[str]
) -> dict[str, Any]:
    statuses = [s["status"] for s in registry["sources"]]
    return {
        "discovered": len(statuses),
        "qualified": sum(s in KEPT_STATUSES for s in statuses),
        "rejected": statuses.count("rejected"),
        "crawled": sum(s in ("crawled", "partially_crawled") for s in statuses),
        "failed": statuses.count("failed"),
        "blocked": statuses.count("blocked"),
        "queries_run": queries_run,
        "source_types_missing": missing,
        "next_suggested_queries": suggested,
    }


def with_crawl_status(registry: dict[str, Any], source_id: str, status: str, when: str | None = None) -> dict:
    """Nouvelle version du registre après la collecte (statut de la source + compteurs du Coverage Ledger)."""
    return with_crawl_statuses(registry, {source_id: status}, when)


def with_crawl_statuses(
    registry: dict[str, Any], statuses: dict[str, str], when: str | None = None
) -> dict[str, Any]:
    updated = {**registry, "sources": []}
    for source in registry["sources"]:
        source = dict(source)
        if source["source_id"] in statuses:
            source["status"] = statuses[source["source_id"]]
            source["last_seen_at"] = when or now_iso()
        updated["sources"].append(source)
    previous = registry["coverage"]
    updated["coverage"] = coverage(
        updated,
        queries_run=previous["queries_run"],
        missing=previous.get("source_types_missing", []),
        suggested=previous.get("next_suggested_queries", []),
    )
    return updated
