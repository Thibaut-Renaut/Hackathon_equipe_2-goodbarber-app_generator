"""GapFiller (P08) : comble les lacunes critiques (identité, contact, offre, horaires, logo), passe bornée.

Déroulé d'une passe (déterministe sauf l'extraction, faite par l'agent `fact_extractor`) :
1. lacunes = familles critiques sans fait non rejeté, ou aucun média logo (`config/gap_filler.json`) ;
2. une page candidate par lacune : d'abord une page du site officiel NON visitée dont l'URL contient un
   mot-clé de la lacune (plan de crawl), sinon une requête ciblée (Tavily puis Exa) dont seuls les résultats
   sur un domaine du Source Registry (sources qualifiées) sont retenus : aucune source non qualifiée ;
3. scrape de la page, extraction, citations vérifiées mot pour mot (FactBuilder) ;
4. lacunes recalculées : comblées ou laissées explicites (jamais remplies par invention).
Bornes : passes = profil (`limits.json → gap_filler.max_passes`), requêtes = profil (`max_queries`), appels =
`tool_policies.json → gap_filler.max_calls` (requête = 1 appel, page = `calls_per_page`). Tout est tracé.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

from app.core.errors import AppError
from app.providers.base import Crawler, ProviderCallContext, SearchProvider
from app.services.crawl import crawl_pages
from app.services.crawl_plan import PlannedPage
from app.services.discovery import registry_domain
from app.services.opendata import OpenDataService, records_document
from app.storage.files import ProjectPaths

# (document, texte markdown) -> (faits vérifiés, nombre de citations rejetées)
Extractor = Callable[[dict[str, Any], str], Awaitable[tuple[list[dict[str, Any]], int]]]


@dataclass
class Gap:
    key: str
    module: str
    label: str
    question: str | None = None  # posée à l'utilisateur si la lacune reste ouverte

    def as_dna_gap(self, action: str) -> dict[str, Any]:
        return {
            "module": self.module,
            "description": f"Lacune critique non comblée par la recherche ciblée : {self.label}",
            "recommended_action": action,
            "suggested_query": None,
        }


@dataclass
class GapFillResult:
    initial: list[Gap] = field(default_factory=list)
    remaining: list[Gap] = field(default_factory=list)
    documents: list[dict[str, Any]] = field(default_factory=list)
    facts: list[dict[str, Any]] = field(default_factory=list)
    reports: list[dict[str, Any]] = field(default_factory=list)  # crawl-report par page tentée
    new_sources: list[dict[str, Any]] = field(default_factory=list)  # jeux open data ajoutés au registre
    open_data_rows: list[tuple[dict[str, Any], dict[str, Any]]] = field(
        default_factory=list
    )  # (source, ligne)
    errors: list[AppError] = field(default_factory=list)
    trace: dict[str, Any] = field(default_factory=dict)

    @property
    def resolved(self) -> list[Gap]:
        left = {g.key for g in self.remaining}
        return [g for g in self.initial if g.key not in left]


def detect_gaps(cfg: dict[str, Any], facts: list[dict[str, Any]], assets: list[dict[str, Any]]) -> list[Gap]:
    counts: dict[str, int] = {}
    for fact in facts:
        if fact["verification_status"] != "rejected":
            counts[fact["family"]] = counts.get(fact["family"], 0) + 1
    asset_types = {a["asset_type"] for a in assets}
    gaps = []
    for key, rule in cfg["critical_gaps"].items():
        if "asset_types" in rule:
            missing = not asset_types & set(rule["asset_types"])
        else:
            missing = sum(counts.get(f, 0) for f in rule["families"]) < rule.get("min_facts", 1)
        if missing:
            gaps.append(Gap(key, rule["module"], rule["label"], rule.get("question")))
    return gaps


def _norm(url: str) -> str:
    parts = urlsplit(url)
    return f"{(parts.hostname or '').removeprefix('www.')}{parts.path.rstrip('/')}".lower()


class GapFiller:
    def __init__(
        self,
        *,
        cfg: dict[str, Any],
        limits: dict[str, Any],  # profil → gap_filler {enabled, max_passes, max_queries}
        max_calls: int,
        searchers: dict[str, SearchProvider],
        crawler: Crawler,
        paths: ProjectPaths,
        open_data: OpenDataService | None = None,
    ) -> None:
        self.open_data = open_data
        self.cfg = cfg
        self.limits = limits
        self.max_calls = max_calls
        self.searchers = searchers
        self.crawler = crawler
        self.paths = paths

    def _official_candidate(
        self, rule: dict[str, Any], skipped: list[dict[str, Any]], seen: set[str]
    ) -> str | None:
        for row in skipped:
            url = row.get("url") or ""
            path = urlsplit(url).path.lower()
            if _norm(url) not in seen and any(k in path for k in rule.get("url_keywords", [])):
                return url
        return None

    async def _search_candidate(
        self,
        rule: dict[str, Any],
        values: dict[str, str],
        sources_by_domain: dict[str, dict[str, Any]],
        seen: set[str],
        ctx: ProviderCallContext,
        log: list[dict[str, Any]],
        errors: list[AppError],
    ) -> str | None:
        provider_name = self._provider(rule)
        if provider_name is None:
            return None
        query = " ".join(rule["query"].format(**values).split())
        entry: dict[str, Any] = {"provider": provider_name, "query": query, "kept": None, "skipped": []}
        log.append(entry)
        try:
            hits = await self.searchers[provider_name].search(
                query, max_results=self.cfg["max_results_per_query"], ctx=ctx
            )
        except AppError as exc:
            errors.append(exc)
            entry["error"] = exc.code.value
            return None
        for hit in hits:
            domain = registry_domain(hit.url)
            if domain not in sources_by_domain:
                entry["skipped"].append({"url": hit.url, "reason": "domaine hors Source Registry"})
            elif _norm(hit.url) in seen:
                entry["skipped"].append({"url": hit.url, "reason": "page déjà collectée"})
            else:
                entry["kept"] = hit.url
                return hit.url
        return None

    def _provider(self, rule: dict[str, Any]) -> str | None:
        """Fournisseur choisi selon la lacune (ordre `providers` de la config), s'il est disponible."""
        if not rule.get("query"):
            return None
        return next((p for p in rule.get("providers", []) if p in self.searchers), None)

    async def _open_data_candidate(
        self,
        project_id: str,
        rule: dict[str, Any],
        values: dict[str, str],
        known_datasets: set[str],
        ctx: ProviderCallContext,
        log: list[dict[str, Any]],
        errors: list[AppError],
    ) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]] | None:
        """Jeux open data trouvés par une requête propre à la lacune ; lignes retenues seulement si elles
        citent le nom de l'entité (règle P05). Un jeu déjà présent dans le registre est ignoré."""
        assert self.open_data is not None
        query = " ".join(rule["open_data_query"].format(**values).split())
        entry: dict[str, Any] = {"provider": "open_data", "query": query, "kept": None, "skipped": []}
        log.append(entry)
        if not query:
            entry["skipped"].append({"url": None, "reason": "requête vide (localisation inconnue)"})
            return None
        outcome = await self.open_data.find(
            values["name"],
            values["location"] or None,
            ctx,
            search_query=query,
            exclude_datasets=frozenset(known_datasets),
        )
        errors += outcome.errors
        entry["skipped"] += [
            {"url": None, "reason": f"jeu {e['dataset_id']} sans ligne citant l'entité"}
            for e in outcome.examined
            if not e["rows"]
        ]
        for match in outcome.matches:
            known_datasets.add(match.source["open_data"]["dataset_id"])
            entry["kept"] = match.source["url"]
            document, row = records_document(project_id, match, self.paths)
            match.source["status"] = "crawled"
            return match.source, document, row
        return None

    async def run(
        self,
        *,
        project_id: str,
        entity_name: str,
        location: str | None,
        registry: dict[str, Any],
        facts: list[dict[str, Any]],
        assets: list[dict[str, Any]],
        crawled_urls: list[str],
        skipped_urls: list[dict[str, Any]],
        extract: Extractor,
        ctx: ProviderCallContext,
    ) -> GapFillResult:
        result = GapFillResult(initial=detect_gaps(self.cfg, facts, assets))
        result.remaining = list(result.initial)
        passes: list[dict[str, Any]] = []
        result.trace = {
            "initial_gaps": [g.key for g in result.initial],
            "passes": passes,
            "bounds": {
                "max_passes": self.limits["max_passes"],
                "max_queries": self.limits["max_queries"],
                "max_calls": self.max_calls,
                "calls_per_page": self.cfg["calls_per_page"],
            },
        }
        sources_by_domain = {
            s["domain"]: s
            for s in registry["sources"]
            if s["status"] != "rejected" and s["source_type"] != "open_data"
        }
        official = next(
            (
                s
                for s in registry["sources"]
                if s["source_type"] == "official_website" and s["status"] != "rejected"
            ),
            None,
        )
        known_datasets = {
            (s.get("open_data") or {}).get("dataset_id")
            for s in registry["sources"]
            if s["source_type"] == "open_data"
        }
        seen = {_norm(u) for u in crawled_urls}
        values = {"name": entity_name, "location": location or ""}
        calls = queries = 0
        all_facts = list(facts)
        for number in range(1, self.limits["max_passes"] + 1):
            if not result.remaining:
                break
            entry: dict[str, Any] = {
                "pass": number,
                "gaps": [g.key for g in result.remaining],
                "pages": [],
                "queries": [],
            }
            passes.append(entry)
            pages_tried = 0
            # Lacune par lacune : une page qui en comble plusieurs évite les appels suivants.
            for gap in result.remaining:
                if gap.key not in {g.key for g in detect_gaps(self.cfg, all_facts, assets)}:
                    entry["pages"].append(
                        {"gap": gap.key, "url": None, "reason": "comblée par une page précédente"}
                    )
                    continue
                rule = self.cfg["critical_gaps"][gap.key]
                if calls + self.cfg["calls_per_page"] > self.max_calls:
                    entry.setdefault("stopped", "plafond d'appels de la policy atteint")
                    break
                url = self._official_candidate(rule, skipped_urls, seen) if official else None
                origin = "page du site officiel non visitée"
                if (
                    url is None
                    and self._provider(rule) is not None
                    and queries < self.limits["max_queries"]
                    and calls + 1 + self.cfg["calls_per_page"] <= self.max_calls
                ):
                    queries += 1
                    calls += 1
                    url = await self._search_candidate(
                        rule, values, sources_by_domain, seen, ctx, entry["queries"], result.errors
                    )
                    origin = "recherche ciblée"
                od_cost = self.cfg["open_data_calls"] + 1  # recherche + lignes, puis extraction
                if (
                    url is None
                    and self.open_data is not None
                    and rule.get("open_data_query")
                    and queries < self.limits["max_queries"]
                    and calls + od_cost <= self.max_calls
                ):
                    queries += 1
                    calls += od_cost
                    found_od = await self._open_data_candidate(
                        project_id, rule, values, known_datasets, ctx, entry["queries"], result.errors
                    )
                    if found_od is not None:
                        source, document, row = found_od
                        result.open_data_rows.append((source, row))
                        pages_tried += 1
                        all_facts += await self._fill_document(gap, source, document, extract, result, entry)
                        continue
                if url is None:
                    entry["pages"].append({"gap": gap.key, "url": None, "reason": "aucune page candidate"})
                    continue
                seen.add(_norm(url))
                calls += self.cfg["calls_per_page"]
                pages_tried += 1
                found = await self._fill_page(
                    project_id, gap, url, origin, sources_by_domain, official, extract, ctx, result, entry
                )
                all_facts += found
            result.remaining = detect_gaps(self.cfg, all_facts, assets)
            entry["remaining_after"] = [g.key for g in result.remaining]
            if not pages_tried:
                break
        result.trace.update(
            {
                "queries_run": queries,
                "calls_planned": calls,
                "resolved": [g.key for g in result.resolved],
                "remaining": [g.key for g in result.remaining],
            }
        )
        return result

    async def _fill_page(
        self,
        project_id: str,
        gap: Gap,
        url: str,
        origin: str,
        sources_by_domain: dict[str, dict[str, Any]],
        official: dict[str, Any] | None,
        extract: Extractor,
        ctx: ProviderCallContext,
        result: GapFillResult,
        entry: dict[str, Any],
    ) -> list[dict[str, Any]]:
        source = sources_by_domain.get(registry_domain(url)) or official
        assert source is not None  # une URL candidate vient toujours du site officiel ou du registre
        outcome = await crawl_pages(
            project_id,
            source,
            [PlannedPage(url, 1.0, f"gap_filler : {gap.label} ({origin})")],
            crawler=self.crawler,
            ctx=ctx,
            paths=self.paths,
            discovered_urls=1,
            unvisited=[],
            metadata_only=source["source_type"] == "social_profile",
        )
        result.errors += outcome.errors
        result.reports.append(outcome.report)
        if not outcome.documents:
            entry["pages"].append(
                {
                    "gap": gap.key,
                    "url": url,
                    "origin": origin,
                    "source_id": source["source_id"],
                    "status": outcome.report["pages"][0]["status"],
                }
            )
            return []
        return await self._fill_document(gap, source, outcome.documents[0], extract, result, entry, origin)

    async def _fill_document(
        self,
        gap: Gap,
        source: dict[str, Any],
        document: dict[str, Any],
        extract: Extractor,
        result: GapFillResult,
        entry: dict[str, Any],
        origin: str = "jeu open data",
    ) -> list[dict[str, Any]]:
        page: dict[str, Any] = {
            "gap": gap.key,
            "url": document["url"],
            "origin": origin,
            "source_id": source["source_id"],
        }
        entry["pages"].append(page)
        text = (self.paths.root / document["storage"]["markdown_path"]).read_text(encoding="utf-8")
        found, rejected = await extract(document, text)
        result.documents.append(document)
        result.facts += found
        if source["source_type"] == "open_data" and source not in result.new_sources:
            result.new_sources.append(source)
        page.update(
            {
                "status": "crawled",
                "document_id": document["document_id"],
                "facts": len(found),
                "quotes_rejected": rejected,
            }
        )
        return found
