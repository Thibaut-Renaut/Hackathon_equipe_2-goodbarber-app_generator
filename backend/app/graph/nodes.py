"""Nœuds du pipeline — signature DÉFINITIVE `async (state) -> partial state` (méthodes de PipelineNodes).

Chaque nœud : événements `node_started` / `node_completed` (ou `node_failed`), enveloppe `agent-result`
validée
(data/runs/<run_id>/agent_results/), mesure de durée et de coût (CostTracker), policy de son node_id pour
tout appel externe. Le contenu web n'entre dans les prompts qu'à travers `untrusted()`.
Les versions P04 sont minimales ; P05–P12 n'en changent que l'intérieur.
"""

from __future__ import annotations

import asyncio
import json
import time
from collections.abc import Awaitable, Callable
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from langgraph.types import interrupt
from sqlalchemy.orm import Session, sessionmaker

from app.agents.base import load_prompt, run_agent, untrusted
from app.agents.brand import BrandAgent, BrandInputs
from app.agents.business_dna import BusinessDnaAgent, DnaInputs
from app.agents.content_architect import ContentArchitectAgent, ContentInputs
from app.agents.mobile_strategy import MobileStrategyAgent, StrategyInputs
from app.agents.sync_mapper import run_sync_mapper
from app.contracts.schema_registry import schema_version, validate
from app.core.config import get_settings
from app.core.costs import CostTracker
from app.core.errors import AppError, ErrorCode
from app.core.events import EventBus
from app.core.ids import new_id
from app.core.policy import PolicyGuard
from app.graph.policies import call_context
from app.graph.state import PipelineState
from app.providers.base import BrowserRenderer, Crawler
from app.providers.goodbarber.gateway import GoodBarberGateway
from app.providers.llm import LLMClient
from app.services import context_builder as cb
from app.services import converters
from app.services.assets import AssetInventoryService, AssetPage
from app.services.blueprint_builder import build_blueprint, check_app_architect
from app.services.brand_minimal import describe_theme, extract_brand_minimal
from app.services.capability_registry import UPDATE_NAME, CapabilityRegistry
from app.services.chunker import chunk_markdown, first_chunk, interleave
from app.services.color_coverage import apply_coverage
from app.services.color_coverage import measure as measure_coverage
from app.services.consolidation import Consolidator
from app.services.crawl import CrawlOutcome, crawl_pages, read_text
from app.services.crawl_plan import CrawlPlanner, PlannedPage
from app.services.discovery import (
    SearchOutcome,
    SourceDiscovery,
    build_registry,
    candidates_table,
    check_qualification,
    with_crawl_statuses,
)
from app.services.discovery import coverage as discovery_coverage
from app.services.fact_builder import FactBuilder
from app.services.gap_filler import GapFiller
from app.services.intake import check_intake, now_iso
from app.services.mechanical import extract as mechanical_extract
from app.services.opendata import OpenDataService, records_document
from app.services.qa_rules import run_qa
from app.services.report import markdown_report, run_metrics
from app.services.style_sampler import ComputedStyleSampler, SamplePage
from app.services.sync_executor import SyncExecutor
from app.services.sync_planner import VALUES_FUNCTION, SyncPlanner, flatten_values
from app.storage.artifacts import ArtifactStore
from app.storage.files import ProjectPaths, atomic_write_json
from app.storage.models import ValidationDecisionRow
from app.storage.repositories import AssetRepository, DocumentRepository, FactRepository, SourceRepository

RendererFactory = Callable[[Path], AbstractAsyncContextManager[BrowserRenderer]]


@dataclass
class PipelineDeps:
    sessions: sessionmaker[Session]
    store: ArtifactStore
    events: EventBus
    cost: CostTracker
    guard: PolicyGuard
    llm: LLMClient
    crawler: Crawler
    renderer_factory: RendererFactory
    gateway_factory: Callable[[], GoodBarberGateway]
    registry_loader: Callable[[], CapabilityRegistry]
    data_dir: Path = field(default_factory=lambda: get_settings().data_dir)
    # P05 : moteurs de recherche ({"exa": …, "tavily": …, "firecrawl_search": …}) et client open data
    searchers: dict[str, Any] = field(default_factory=dict)
    open_data: Any | None = None
    # P07 : charte par l'agent brand (mesures ComputedStyleSampler + médias téléchargés + vision).
    # False (tests du graphe) : charte déterministe minimale de P04 seulement.
    brand_agent: bool = False

    def __post_init__(self) -> None:
        self.facts = FactRepository(self.sessions)
        self.documents = DocumentRepository(self.sessions)
        self.assets = AssetRepository(self.sessions)
        self.sources = SourceRepository(self.sessions)


@dataclass
class NodeOutput:
    output_type: str = "none"
    ref: str | None = None
    data: dict[str, Any] | None = None
    refs: dict[str, str] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)
    errors: list[AppError] = field(default_factory=list)  # erreurs non bloquantes (le nœud a continué)
    state: dict[str, Any] = field(default_factory=dict)
    human_wait_ms: int = 0
    skipped: bool = False


class _ReusingCrawler:
    """Le crawl réutilise la lecture de l'accueil faite par la découverte (même run, même processus) :
    un appel Firecrawl de moins par run. Tout le reste est délégué au vrai fournisseur."""

    def __init__(self, crawler: Any, cache: dict[str, Any]) -> None:
        self._crawler, self._cache = crawler, cache

    async def scrape(self, url: str, *, ctx: Any) -> Any:
        cached = self._cache.pop(url, None)
        return cached if cached is not None else await self._crawler.scrape(url, ctx=ctx)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._crawler, name)


class PipelineNodes:
    def __init__(self, deps: PipelineDeps) -> None:
        self.d = deps
        self.limits_cfg = get_settings().config["limits"]
        self._home_reads: dict[str, dict[str, Any]] = {}  # run_id → {url: ScrapeResult}

    def _crawler(self, state: PipelineState) -> Any:
        return _ReusingCrawler(self.d.crawler, self._home_reads.setdefault(state["run_id"], {}))

    # -- outillage commun ---------------------------------------------------------------------------------

    def _branding(self, state: PipelineState) -> Callable[[str], Awaitable[dict[str, Any]]] | None:
        """Secours charte : format `branding` de Firecrawl si le fournisseur de crawl le propose."""
        method = getattr(self.d.crawler, "branding", None)
        if method is None:
            return None
        ctx = self._ctx(state, "brand_extraction")
        return lambda url: method(url, ctx=ctx)

    def _paths(self, project_id: str) -> ProjectPaths:
        return ProjectPaths(project_id, self.d.data_dir).ensure()

    def _run_dir(self, run_id: str) -> Path:
        path = self.d.data_dir / "runs" / run_id
        path.mkdir(parents=True, exist_ok=True)
        return path

    def _restore_cost(self, state: PipelineState) -> None:
        run_id = state["run_id"]
        if self.d.cost.is_started(run_id):
            return
        saved = self._run_dir(run_id) / "cost_state.json"
        if saved.exists():
            self.d.cost.import_state(run_id, json.loads(saved.read_text(encoding="utf-8")))
        else:
            self.d.cost.start_run(run_id, state["project_id"], limits_profile=self._profile_name(state))

    def _save_cost(self, run_id: str) -> None:
        atomic_write_json(self._run_dir(run_id) / "cost_state.json", self.d.cost.export_state(run_id))

    def _profile_name(self, state: PipelineState) -> str:
        ref = (state.get("refs") or {}).get("project_intake")
        if ref:
            return self.d.store.load(ref, state["project_id"])["run_settings"]["limits_profile"]
        return "demo"

    def _profile(self, state: PipelineState) -> dict[str, Any]:
        return self.limits_cfg["profiles"][self._profile_name(state)]

    def _load(self, state: PipelineState, kind: str) -> dict[str, Any]:
        ref = (state.get("refs") or {}).get(kind)
        if not ref:
            raise AppError(ErrorCode.not_found, f"Artefact {kind} absent de l'état du run", False)
        return self.d.store.load(ref, state["project_id"])

    def _next_version(self, project_id: str, kind: str) -> int:
        return len(self.d.store.list_versions(project_id, kind)) + 1

    def _domains(self, state: PipelineState) -> frozenset[str]:
        ref = (state.get("refs") or {}).get("source_registry")
        if not ref:
            return frozenset()
        registry = self.d.store.load(ref, state["project_id"])
        return frozenset(s["domain"] for s in registry["sources"] if s["status"] != "rejected")

    def _ctx(self, state: PipelineState, node_id: str):  # noqa: ANN202
        return call_context(node_id, state["run_id"], self.d.cost, self._domains(state))

    def _envelope(
        self,
        state: PipelineState,
        node_id: str,
        out: NodeOutput,
        status: str,
        duration_ms: int,
        errors: list[AppError],
    ) -> dict[str, Any]:
        step = next((s for s in self.d.cost.snapshot(state["run_id"])["steps"] if s["node"] == node_id), None)
        envelope = {
            "schema_version": schema_version("agent-result"),
            "project_id": state["project_id"],
            "run_id": state["run_id"],
            "node_id": node_id,
            "output_type": out.output_type,
            "artifact_ref": out.ref if out.output_type != "none" else None,
            "status": status,
            "created_at": now_iso(),
            "data": out.data if out.output_type != "none" else None,
            "warnings": out.warnings,
            "errors": [
                {
                    "code": e.code.value,
                    "message": e.message[:500],
                    "retryable": e.retryable,
                    "provider": e.provider,
                }
                for e in errors
            ],
            "metrics": {
                "duration_ms": duration_ms,
                "llm_calls": step["llm_calls"] if step else 0,
                "input_tokens": step["input_tokens"] if step else 0,
                "output_tokens": step["output_tokens"] if step else 0,
                "cost_usd": step["cost_usd"] if step else 0.0,
            },
        }
        problems = validate("agent-result", envelope)
        if problems:
            raise AppError(
                ErrorCode.schema_validation,
                f"Enveloppe {node_id} invalide : " + " ; ".join(problems[:3]),
                False,
            )
        return envelope

    def _write_envelope(self, run_id: str, name: str, envelope: dict[str, Any]) -> None:
        atomic_write_json(self._run_dir(run_id) / "agent_results" / f"{name}.json", envelope)

    async def _warn(self, state: PipelineState, node_id: str, exc: AppError) -> None:
        await self.d.events.publish(
            state["run_id"],
            "warning",
            node_id,
            exc.message[:500],
            data={"code": exc.code.value, "provider": exc.provider},
        )

    async def _node(
        self, state: PipelineState, node_id: str, body: Callable[[], Awaitable[NodeOutput]]
    ) -> dict:
        run_id = state["run_id"]
        self._restore_cost(state)
        await self.d.events.publish(run_id, "node_started", node_id, f"Début : {node_id}")
        started = time.monotonic()
        try:
            out = await body()
        except AppError as exc:
            duration = int((time.monotonic() - started) * 1000)
            self.d.cost.node_finished(run_id, node_id, status="failed", duration_ms=duration)
            envelope = self._envelope(state, node_id, NodeOutput(), "failed", duration, [exc])
            self._write_envelope(run_id, node_id, envelope)
            self._save_cost(run_id)
            await self.d.events.publish(
                run_id, "node_failed", node_id, exc.message[:500], data={"code": exc.code.value}
            )
            raise
        duration = max(int((time.monotonic() - started) * 1000) - out.human_wait_ms, 0)
        self.d.cost.node_finished(
            run_id,
            node_id,
            status="skipped" if out.skipped else "completed",
            duration_ms=duration,
            human_wait_ms=out.human_wait_ms,
        )
        status = "completed_with_warnings" if (out.warnings or out.errors) else "completed"
        envelope = self._envelope(state, node_id, out, status, duration, out.errors)
        self._write_envelope(run_id, node_id, envelope)
        self._save_cost(run_id)
        for kind, ref in {**out.refs, **({out.output_type: out.ref} if out.ref else {})}.items():
            await self.d.events.publish(
                run_id, "artifact_created", node_id, f"Artefact {ref}", artifact_ref=ref, data={"type": kind}
            )
        await self.d.events.publish(
            run_id,
            "node_completed",
            node_id,
            f"Fin : {node_id}{' (désactivé)' if out.skipped else ''}",
            artifact_ref=out.ref,
            data={"duration_ms": duration, "warnings": len(out.warnings), "status": status},
        )
        refs = dict(out.refs)
        if out.ref and out.output_type != "none":
            refs[out.output_type] = out.ref
        update: dict[str, Any] = {
            "refs": refs,
            "warnings": [f"{node_id} : {w}" for w in out.warnings],
            "errors": [{**e.to_dict(), "node": node_id} for e in out.errors],
        }
        update.update(out.state)
        return update

    def _save(self, state: PipelineState, kind: str, data: dict[str, Any], status: str = "draft") -> str:
        return self.d.store.save(state["project_id"], kind, data, status=status)

    # -- 1. intake / capacités / sources ------------------------------------------------------------------

    async def intake(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            intake = self._load(state, "project_intake")
            check_intake(intake)
            return NodeOutput("project_intake", state["refs"]["project_intake"], intake)

        return await self._node(state, "intake", body)

    async def goodbarber_capabilities(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            registry = self.d.registry_loader()
            latest = self.d.store.latest(state["project_id"], "goodbarber_capabilities")
            if latest and self.d.store.load(latest, state["project_id"]) == registry.data:
                ref = latest
            else:
                ref = self._save(state, "goodbarber_capabilities", registry.data)
            allowed = sum(c["allowed_in_sync"] for c in registry.data["capabilities"])
            return NodeOutput(
                "goodbarber_capabilities",
                ref,
                registry.data,
                warnings=[] if allowed else ["aucune capacité autorisée en sync"],
            )

        return await self._node(state, "goodbarber_capabilities", body)

    def _extra_docs_path(self, state: PipelineState) -> Path:
        return self._run_dir(state["run_id"]) / "extra_documents.json"

    def _add_extra_documents(self, state: PipelineState, ids: list[str]) -> None:
        """Documents hors site officiel (open data, sources tierces) : relus par l'extraction."""
        path = self._extra_docs_path(state)
        current = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        atomic_write_json(path, current + [i for i in ids if i not in current])

    def _source_report(
        self, state: PipelineState, source: dict[str, Any], rows: list[dict[str, Any]], crawler: str
    ) -> dict[str, Any]:
        stored = sum(r["status"] == "crawled" for r in rows)
        return {
            "schema_version": schema_version("crawl-report"),
            "project_id": state["project_id"],
            "source_id": source["source_id"],
            "started_at": now_iso(),
            "finished_at": now_iso(),
            "crawler": crawler,
            "pages": rows,
            "coverage": {
                "discovered_urls": len(rows),
                "attempted_urls": len(rows),
                "stored_documents": stored,
                "failed_urls": sum(r["status"] == "failed" for r in rows),
                "blocked_urls": sum(r["status"] == "blocked" for r in rows),
                "unvisited_urls": 0,
                "unvisited_reasons": [],
            },
            "limits_hit": [],
            "overall_status": "completed" if stored else "failed",
        }

    async def source_discovery(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            intake = self._load(state, "project_intake")
            limits = self._profile(state)["discovery"]
            official_url = (intake.get("urls") or [""])[0]
            name = intake.get("entity_name") or official_url
            ctx = self._ctx(state, "source_discovery")
            warnings: list[str] = []
            errors: list[AppError] = []
            discovery = SourceDiscovery(
                searchers=self.d.searchers,
                limits=limits,
                platforms=get_settings().config["crawl"].get("outbound_platforms", {}),
                excluded=(state.get("options") or {}).get("excluded_platforms") or [],
            )
            search = (  # sans URL fournie, la recherche par nom suffit à trouver des sources
                await discovery.search(intake, official_url, ctx)
                if self.d.searchers and (official_url or intake.get("entity_name"))
                else SearchOutcome([], 0, {})
            )
            errors += search.errors
            links: list[str] = []
            if official_url:
                try:  # liens sortants de l'accueil : preuves d'officialité des réseaux / annuaires
                    home = await self.d.crawler.scrape(official_url, ctx=ctx)
                    links = home.links
                    self._home_reads.setdefault(state["run_id"], {})[official_url] = home
                except AppError as exc:
                    errors.append(exc)
                    warnings.append(f"Liens de l'accueil indisponibles ({exc.code.value})")
            outbound = discovery.outbound(official_url, links)
            candidates = discovery.candidates(official_url, search.merged, outbound, max_candidates=25)
            qualification = None
            if candidates:
                known = {c.candidate_id for c in candidates}
                try:
                    agent = await run_agent(
                        "source_qualifier",
                        {
                            "entity_name": name,
                            "description": intake.get("description") or "non fournie",
                            "location_hint": intake.get("location_hint") or "non précisée",
                            "user_urls": ", ".join(intake.get("urls") or []) or "aucune",
                            "official_outbound_links": "\n".join(f"- {u} ({k})" for u, k in outbound)
                            or "aucun",
                            "candidates": untrusted("résultats de recherche", candidates_table(candidates)),
                        },
                        llm=self.d.llm,
                        ctx=ctx,
                        semantic_check=lambda d: check_qualification(d, known),
                    )
                    qualification = agent.data
                    qualification["candidates"] = [
                        c for c in qualification["candidates"] if c["candidate_id"] in known
                    ]
                    warnings += [f"qualification : {v}" for v in agent.violations]
                except AppError as exc:
                    errors.append(exc)
                    warnings.append(f"Qualification indisponible ({exc.code.value}) : sources non qualifiées")
            paths = self._paths(state["project_id"])
            od_sources: list[dict[str, Any]] = []
            od_docs: list[dict[str, Any]] = []
            od_reports: list[tuple[dict[str, Any], dict[str, Any]]] = []
            examined: list[dict[str, Any]] = []
            if self.d.open_data is not None:
                service = OpenDataService(
                    self.d.open_data,
                    get_settings().config["open_data"],
                    max_datasets=limits["open_data_max_datasets"],
                )
                found = await service.find(name, intake.get("location_hint"), ctx)
                errors += found.errors
                examined = found.examined
                for match in found.matches:
                    document, row = records_document(state["project_id"], match, paths)
                    match.source["status"] = "crawled"
                    od_sources.append(match.source)
                    od_docs.append(document)
                    od_reports.append((match.source, row))
            registry, more = build_registry(
                state["project_id"],
                intake,
                candidates=candidates,
                qualification=qualification,
                open_data_sources=od_sources,
                queries_run=search.queries_run,
                min_relevance=limits["min_source_relevance"],
                max_sources=limits["max_sources"],
            )
            warnings += more
            ref = self._save(state, "source_registry", registry)
            for source in registry["sources"]:
                self.d.sources.upsert(state["project_id"], source)
                if source["status"] != "rejected":
                    await self.d.events.publish(
                        state["run_id"],
                        "source_discovered",
                        "source_discovery",
                        f"Source {source['source_type']} : {source['domain']} ({source['officiality']})",
                        data={"source_id": source["source_id"], "url": source["url"]},
                    )
            for document in od_docs:
                self.d.documents.upsert(state["project_id"], document)
            for source, row in od_reports:
                self._save(state, "crawl_report", self._source_report(state, source, [row], "open_data_api"))
            self._add_extra_documents(state, [d["document_id"] for d in od_docs])
            atomic_write_json(
                self._run_dir(state["run_id"]) / "discovery.json",
                {
                    "queries": search.log,
                    "provider_contribution": search.contribution,
                    "official_outbound_links": [{"url": u, "type": k} for u, k in outbound],
                    "candidates": [c.__dict__ for c in candidates],
                    "open_data_examined": examined,
                },
            )
            for exc in errors:
                await self._warn(state, "source_discovery", exc)
            if search.contribution:
                summary = ", ".join(
                    f"{p} {v['found']} (dont {v['unique']} seul)" for p, v in search.contribution.items()
                )
                warnings.append(f"contribution des fournisseurs : {summary}")
            return NodeOutput("source_registry", ref, registry, warnings=warnings, errors=errors)

        return await self._node(state, "source_discovery", body)

    # -- 2. collecte ----------------------------------------------------------------------------------------

    def _plan_path(self, state: PipelineState) -> Path:
        return self._run_dir(state["run_id"]) / "crawl_plan.json"

    async def crawl_plan(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            registry = self._load(state, "source_registry")
            source = next(
                (
                    s
                    for s in registry["sources"]
                    if s["source_type"] == "official_website" and s["status"] != "rejected"
                ),
                None,
            )
            if source is None:  # ni URL fournie ni site officiel identifié : sources tierces seulement
                atomic_write_json(
                    self._plan_path(state),
                    {"source_id": None, "discovered_urls": 0, "pages": [], "skipped": []},
                )
                return NodeOutput(warnings=["Aucun site officiel : pas de plan de crawl du site"])
            ctx = self._ctx(state, "crawl_plan")
            warnings: list[str] = []
            errors: list[AppError] = []
            links: list[dict[str, Any]] = []
            mapper = getattr(self.d.crawler, "map_links", None)
            try:
                if mapper is not None:
                    links = await mapper(source["url"], limit=100, ctx=ctx)
                else:
                    links = [{"url": u} for u in await self.d.crawler.map(source["url"], limit=100, ctx=ctx)]
            except AppError as exc:  # le plan se replie sur l'accueil seul : le run continue
                errors.append(exc)
                warnings.append(f"Carte du site indisponible ({exc.code.value}) : accueil seul")
                await self._warn(state, "crawl_plan", exc)
            max_pages = self.limits_cfg["profiles"][self._profile_name(state)]["crawling"][
                "max_pages_official_site"
            ]
            planner = CrawlPlanner()
            pages, skipped = planner.plan(source["url"], links, max_pages)
            atomic_write_json(
                self._plan_path(state),
                {
                    "source_id": source["source_id"],
                    "discovered_urls": len(links) + 1,
                    "pages": [p.__dict__ for p in pages],
                    "skipped": skipped,
                },
            )
            return NodeOutput(warnings=warnings, errors=errors)

        return await self._node(state, "crawl_plan", body)

    async def crawl(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            registry = self._load(state, "source_registry")
            plan = json.loads(self._plan_path(state).read_text(encoding="utf-8"))
            paths = self._paths(state["project_id"])
            if plan["source_id"] is None:
                return await self._crawl_without_official(state, registry, paths)
            source = next(s for s in registry["sources"] if s["source_id"] == plan["source_id"])
            # pages tierces lues EN MÊME TEMPS que le site officiel (avant : après)
            third_task = asyncio.create_task(self._crawl_third_parties(state, registry, paths))
            try:
                outcome = await crawl_pages(
                    state["project_id"],
                    source,
                    [PlannedPage(**p) for p in plan["pages"]],
                    crawler=self._crawler(state),
                    ctx=self._ctx(state, "crawl"),
                    paths=paths,
                    discovered_urls=plan["discovered_urls"],
                    unvisited=plan["skipped"],
                    concurrency=self._profile(state)["crawling"]["max_concurrency"],
                )
            except BaseException:
                third_task.cancel()
                raise
            for exc in outcome.errors:
                await self._warn(state, "crawl", exc)
            if not outcome.documents:
                third_task.cancel()
                raise AppError(ErrorCode.not_found, "Aucune page collectée sur le site officiel", False)
            for doc in outcome.documents:
                self.d.documents.upsert(state["project_id"], doc)
                await self.d.events.publish(
                    state["run_id"],
                    "document_stored",
                    "crawl",
                    f"Page : {doc['url']}",
                    data={"document_id": doc["document_id"]},
                )
            statuses = {
                source["source_id"]: "crawled"
                if outcome.report["overall_status"] == "completed"
                else "partially_crawled"
            }
            warnings = [
                f"{r['url']} : {r['reason']}"
                for r in outcome.report["pages"]
                if r["status"] in ("failed", "blocked")
            ]
            third = await third_task
            statuses.update(third["statuses"])
            warnings += third["warnings"]
            report_ref = self._save(state, "crawl_report", outcome.report)  # dernier = site officiel
            updated = with_crawl_statuses(registry, statuses)
            registry_ref = self._save(state, "source_registry", updated)
            for item in updated["sources"]:
                if item["source_id"] in statuses:
                    self.d.sources.upsert(state["project_id"], item)
            return NodeOutput(
                "crawl_report",
                report_ref,
                outcome.report,
                refs={"source_registry": registry_ref},
                warnings=warnings,
                errors=outcome.errors,
            )

        return await self._node(state, "crawl", body)

    async def _crawl_without_official(
        self, state: PipelineState, registry: dict[str, Any], paths: ProjectPaths
    ) -> NodeOutput:
        third = await self._crawl_third_parties(state, registry, paths)
        extra = self._extra_docs_path(state)
        if not (extra.exists() and json.loads(extra.read_text(encoding="utf-8"))):
            raise AppError(ErrorCode.not_found, "Aucun document collecté (ni site officiel, ni tiers)", False)
        report = self._source_report(state, {"source_id": None}, [], "firecrawl")
        report["source_id"] = registry["sources"][0]["source_id"] if registry["sources"] else None
        report["overall_status"] = "completed_with_warnings"
        updated = with_crawl_statuses(registry, third["statuses"])
        registry_ref = self._save(state, "source_registry", updated)
        for item in updated["sources"]:
            if item["source_id"] in third["statuses"]:
                self.d.sources.upsert(state["project_id"], item)
        report_ref = self._save(state, "crawl_report", report)
        return NodeOutput(
            "crawl_report",
            report_ref,
            report,
            refs={"source_registry": registry_ref},
            warnings=["Aucun site officiel : seules les sources tierces sont collectées", *third["warnings"]],
        )

    async def _crawl_third_parties(
        self, state: PipelineState, registry: dict[str, Any], paths: ProjectPaths
    ) -> dict[str, Any]:
        """Une page par source tierce qualifiée (priorité, puis pertinence), plafond du profil ; réseaux
        sociaux : métadonnées Open Graph seulement. Un échec n'arrête rien (motif dans le crawl-report)."""
        crawling = self._profile(state)["crawling"]
        third = sorted(
            (
                s
                for s in registry["sources"]
                if s["status"] == "qualified" and s["source_type"] not in ("official_website", "open_data")
            ),
            key=lambda s: (s["crawl_priority"] or 99, -s["relevance"]),
        )[: crawling["max_pages_third_party"]]
        semaphore = asyncio.Semaphore(crawling["max_concurrency"])
        ctx = self._ctx(state, "crawl")

        async def one(source: dict[str, Any]) -> tuple[dict[str, Any], CrawlOutcome]:
            async with semaphore:
                outcome = await crawl_pages(
                    state["project_id"],
                    source,
                    [PlannedPage(source["url"], source["relevance"], "source tierce qualifiée")],
                    crawler=self._crawler(state),
                    ctx=ctx,
                    paths=paths,
                    discovered_urls=1,
                    unvisited=[],
                    metadata_only=source["source_type"] == "social_profile",
                )
                return source, outcome

        results = await asyncio.gather(*(one(s) for s in third))
        statuses: dict[str, str] = {}
        warnings: list[str] = []
        ids: list[str] = []
        for source, outcome in results:
            for exc in outcome.errors:
                await self._warn(state, "crawl", exc)
            for doc in outcome.documents:
                self.d.documents.upsert(state["project_id"], doc)
                ids.append(doc["document_id"])
                await self.d.events.publish(
                    state["run_id"],
                    "document_stored",
                    "crawl",
                    f"Page tierce : {doc['url']}",
                    data={"document_id": doc["document_id"]},
                )
            self._save(state, "crawl_report", outcome.report)
            row = outcome.report["pages"][0]
            statuses[source["source_id"]] = {"crawled": "crawled", "blocked": "blocked"}.get(
                row["status"], "failed"
            )
            if row["status"] != "crawled":
                warnings.append(f"{source['url']} : {row['reason']}")
        self._add_extra_documents(state, ids)
        return {"statuses": statuses, "warnings": warnings}

    def _documents(self, state: PipelineState, *, official_only: bool = False) -> list[dict[str, Any]]:
        """Pages du site officiel (accueil d'abord), puis documents des autres sources (open data, tiers)."""
        report = self._load(state, "crawl_report")
        ids = [p["document_id"] for p in report["pages"] if p.get("document_id")]
        extra = self._extra_docs_path(state)
        if not official_only and extra.exists():
            ids += [i for i in json.loads(extra.read_text(encoding="utf-8")) if i not in ids]
        return [self.d.documents.get(i) for i in ids]

    async def mechanical_extraction(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            paths = self._paths(state["project_id"])
            intake = self._load(state, "project_intake")
            registry = self._load(state, "source_registry")
            builder = FactBuilder(
                state["project_id"],
                intake.get("entity_name") or registry["entity_resolution"]["primary_name"],
            )
            max_assets = self._profile(state)["crawling"]["max_assets_per_page"]
            facts: list[dict[str, Any]] = []
            assets: list[dict[str, Any]] = []
            seen_assets: set[str] = set()
            warnings: list[str] = []
            # extraction mécanique : site officiel seulement (métadonnées, logo, contacts de l'entité)
            for rank, doc in enumerate(self._documents(state, official_only=True)):
                storage = doc["storage"]
                meta_text = read_text(paths, storage["structured_data_path"])
                metadata = (json.loads(meta_text) if meta_text else {}).get("metadata") or {}
                result = mechanical_extract(
                    document=doc,
                    html=read_text(paths, storage["html_path"]),
                    metadata_file_text=meta_text,
                    metadata=metadata,
                    builder=builder,
                    max_assets=max_assets,
                    is_home=rank == 0,
                )
                facts += result.facts
                warnings += [f"{doc['url']} : {w}" for w in result.warnings]
                for asset in result.assets:
                    if asset["source_url"] not in seen_assets:
                        seen_assets.add(asset["source_url"])
                        assets.append(asset)
                self.d.documents.upsert(
                    state["project_id"],
                    {**doc, "processing": {**doc["processing"], "mechanical_extraction": "done"}},
                )
            self.d.facts.add_many(facts)
            for asset in assets:
                self.d.assets.upsert(state["project_id"], asset)
            inventory = {
                "schema_version": schema_version("asset-inventory"),
                "project_id": state["project_id"],
                "assets": assets,
                "coverage": {
                    "assets_detected": len(assets),
                    "assets_downloaded": 0,
                    "assets_skipped": len(assets),
                    "vision_calls": 0,
                    "skip_reasons": ["P04 : médias référencés, non téléchargés"],
                },
            }
            ref = self._save(state, "asset_inventory", inventory)
            await self.d.events.publish(
                state["run_id"],
                "facts_extracted",
                "mechanical_extraction",
                f"{len(facts)} fait(s) mécanique(s)",
                data={"facts": len(facts)},
            )
            return NodeOutput("asset_inventory", ref, inventory, warnings=warnings)

        return await self._node(state, "mechanical_extraction", body)

    async def semantic_extraction(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            paths = self._paths(state["project_id"])
            intake = self._load(state, "project_intake")
            registry = self._load(state, "source_registry")
            entity = intake.get("entity_name") or registry["entity_resolution"]["primary_name"]
            prompt = load_prompt("fact_extractor")
            builder = FactBuilder(
                state["project_id"], entity, prompt_version=f"fact_extractor@{prompt.version}"
            )
            extraction = self._profile(state)["extraction"]
            documents = self._documents(state)
            per_document = []
            chunks_created: dict[str, int] = {}
            for doc in documents:
                found = chunk_markdown(
                    doc["document_id"],
                    read_text(paths, doc["storage"]["markdown_path"]),
                    extraction["max_chunk_chars"],
                )
                chunks_created[doc["document_id"]] = len(found)
                per_document.append([(doc, c) for c in found])
            # budget du profil : 1er chunk de chaque document, puis 2e… ; le reste est compté, jamais caché
            chunks, deferred = interleave(per_document, extraction.get("max_chunks_per_run", 10**6))
            semaphore = asyncio.Semaphore(extraction["max_parallel_llm_calls"])
            ctx = self._ctx(state, "semantic_extraction")

            async def extract_one(index: int, doc: dict[str, Any], chunk: dict[str, Any]) -> tuple[Any, ...]:
                variables = {
                    "chunk_content": untrusted(doc["url"], chunk["text"]),
                    "chunk_count": len(chunks),
                    "chunk_index": index + 1,
                    "document_title": untrusted(doc["url"], doc.get("title") or "(sans titre)"),
                    "document_url": doc.get("final_url") or doc["url"],
                    "entity_name": entity,
                    "heading_path": " > ".join(chunk["heading_path"]) or "(début du document)",
                    "location_hint": intake.get("location_hint") or "non précisé",
                }
                async with semaphore:
                    started = time.monotonic()
                    try:
                        agent = await run_agent("fact_extractor", variables, llm=self.d.llm, ctx=ctx)
                    except AppError as exc:
                        return doc, chunk, None, exc, int((time.monotonic() - started) * 1000)
                    return doc, chunk, agent, None, int((time.monotonic() - started) * 1000)

            results = await asyncio.gather(*(extract_one(i, d, c) for i, (d, c) in enumerate(chunks)))
            total_facts, rejected_total = 0, 0
            warnings: list[str] = []
            errors: list[AppError] = []
            processed: dict[str, int] = {}
            failed_docs: set[str] = set()
            facts_per_doc: dict[str, int] = {}
            for doc, chunk, agent, exc, duration in results:
                facts: list[dict[str, Any]] = []
                rejected = 0
                if agent is not None:
                    for item in agent.data["facts"]:
                        fact = builder.from_llm(item, document=doc, chunk=chunk)
                        if fact is None:
                            rejected += 1
                        else:
                            facts.append(fact)
                    self.d.facts.add_many(facts)
                else:
                    errors.append(exc)
                    await self._warn(state, "semantic_extraction", exc)
                total_facts += len(facts)
                rejected_total += rejected
                families_checked = agent.data["families_checked"] if agent else []
                batch = {
                    "schema_version": schema_version("extraction-batch"),
                    "project_id": state["project_id"],
                    "document_id": doc["document_id"],
                    "chunk_id": chunk["chunk_id"],
                    "heading_path": chunk["heading_path"],
                    "char_range": [chunk["start"], chunk["end"]],
                    "extraction_status": "failed"
                    if agent is None
                    else (
                        "no_relevant_facts"
                        if not facts and not rejected
                        else ("partial" if rejected else "completed")
                    ),
                    "fact_refs": [f["fact_id"] for f in facts],
                    "families_checked": families_checked,
                    "families_with_findings": sorted({f["family"] for f in facts}),
                    "quotes_rejected": rejected,
                    "repair_attempts": (agent.attempts - 1) if agent else 0,
                    "unresolved_entities": agent.data["unresolved_entities"] if agent else [],
                    "contradiction_refs": [],
                    "llm_call": {
                        "model": agent.model,
                        "prompt_file": "agent_prompts/fact_extractor.md",
                        "input_tokens": agent.input_tokens,
                        "output_tokens": agent.output_tokens,
                        "duration_ms": agent.duration_ms,
                    }
                    if agent
                    else None,
                    "warnings": [],
                    "failure_reason": exc.message[:300] if exc else None,
                }
                batch_ref = self._save(state, "extraction_batch", batch)
                chunk_envelope = self._envelope(
                    state,
                    "semantic_extraction",
                    NodeOutput("extraction_batch", batch_ref, batch, warnings=batch["warnings"]),
                    "failed" if agent is None else "completed",
                    duration,
                    [exc] if exc else [],
                )
                self._write_envelope(
                    state["run_id"], f"semantic_extraction__{chunk['chunk_id']}", chunk_envelope
                )
                await self.d.events.publish(
                    state["run_id"],
                    "facts_extracted",
                    "semantic_extraction",
                    f"{len(facts)} fait(s) sur {doc['url']}",
                    artifact_ref=batch_ref,
                    data={"facts": len(facts), "quotes_rejected": rejected},
                )
                processed[doc["document_id"]] = processed.get(doc["document_id"], 0) + 1
                facts_per_doc[doc["document_id"]] = facts_per_doc.get(doc["document_id"], 0) + len(facts)
                if agent is None:
                    failed_docs.add(doc["document_id"])
            for doc in documents:  # Coverage Ledger : chunks créés / traités par document
                created = chunks_created[doc["document_id"]]
                done = processed.get(doc["document_id"], 0)
                if created == 0:
                    status = "skipped"
                elif doc["document_id"] in failed_docs and done == 1:
                    status = "failed"
                elif done < created or doc["document_id"] in failed_docs:
                    status = "partial"
                else:
                    status = "done"
                self.d.documents.upsert(
                    state["project_id"],
                    {
                        **doc,
                        "processing": {
                            **doc["processing"],
                            "chunks_created": created,
                            "chunks_processed": done,
                            "facts_extracted": facts_per_doc.get(doc["document_id"], 0),
                            "semantic_extraction": status,
                            "skip_reason": "aucun texte exploitable"
                            if created == 0
                            else (
                                f"budget du profil : {created - done} chunk(s) non traité(s)"
                                if done < created
                                else None
                            ),
                        },
                    },
                )
            if deferred:
                warnings.append(
                    f"{len(deferred)} chunk(s) non traité(s) : budget max_chunks_per_run "
                    f"({len(chunks)}/{len(chunks) + len(deferred)})"
                )
            if rejected_total:
                warnings.append(f"{rejected_total} fait(s) rejeté(s) : citation introuvable dans la page")
            if chunks and len(errors) == len(chunks):
                raise AppError(
                    ErrorCode.invalid_llm_output, "Extraction sémantique en échec sur toutes les pages", False
                )
            return NodeOutput(
                warnings=warnings + [f"{total_facts} fait(s) sémantique(s) vérifié(s)"], errors=errors
            )

        return await self._node(state, "semantic_extraction", body)

    async def consolidation(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            registry = self._load(state, "source_registry")
            facts = self.d.facts.query(state["project_id"], exclude_status=())
            result = Consolidator(get_settings().config["review_policy"], registry["sources"]).run(facts)
            before = {f["fact_id"]: f for f in facts}
            changed = 0
            for fact_id, fact in result.facts.items():
                old = before[fact_id]
                fields = {k: fact[k] for k in FactRepository.UPDATABLE if fact.get(k) != old.get(k)}
                if fields:  # seuls les champs de consolidation changent ; le contenu observé reste intact
                    self.d.facts.update_status(fact_id, **fields)
                    changed += 1
            summary = result.summary()
            atomic_write_json(self._run_dir(state["run_id"]) / "consolidation.json", summary)
            await self.d.events.publish(
                state["run_id"],
                "facts_extracted",  # enum workflow-event : pas de type dédié à la consolidation
                "consolidation",
                f"{summary['unique_facts']} fait(s) uniques, {result.duplicates} doublon(s), "
                f"{len(result.contradictions)} contradiction(s)",
                data={
                    "facts": summary["facts"],
                    "unique_facts": summary["unique_facts"],
                    "duplicates": result.duplicates,
                    "corroborated": result.corroborated,
                    "contradictions": len(result.contradictions),
                    "mean_confidence": summary["mean_confidence"],
                },
            )
            warnings = [
                f"contradiction {c['predicate']} : {', '.join(map(str, c['values']))[:200]}"
                for c in result.contradictions
            ]
            return NodeOutput(
                warnings=warnings
                + [
                    f"{summary['facts']} fait(s) consolidé(s), {changed} mis à jour, confiance moyenne "
                    f"{summary['mean_confidence']}"
                ]
            )

        return await self._node(state, "consolidation", body)

    def _gap_trace_path(self, state: PipelineState) -> Path:
        return self._run_dir(state["run_id"]) / "gap_filler.json"

    async def gap_filler(self, state: PipelineState) -> dict:
        """P08 : une passe bornée sur les lacunes critiques (services/gap_filler.py) ; trace dans
        data/runs/<run_id>/gap_filler.json, lue par business_dna (lacunes restantes explicites)."""

        async def body() -> NodeOutput:
            limits = self._profile(state)["gap_filler"]
            if not (state.get("options") or {}).get("gap_filler", True) or not limits.get("enabled", True):
                return NodeOutput(warnings=["désactivé"], skipped=True)
            project_id = state["project_id"]
            paths = self._paths(project_id)
            intake = self._load(state, "project_intake")
            registry = self._load(state, "source_registry")
            inventory = self._load(state, "asset_inventory")
            entity = intake.get("entity_name") or registry["entity_resolution"]["primary_name"]
            documents = self._documents(state)
            plan_path = self._plan_path(state)
            plan = json.loads(plan_path.read_text(encoding="utf-8")) if plan_path.exists() else {}
            cfg = get_settings().config["gap_filler"]
            ctx = self._ctx(state, "gap_filler")
            prompt = load_prompt("fact_extractor")
            builder = FactBuilder(project_id, entity, prompt_version=f"fact_extractor@{prompt.version}")
            max_chars = self._profile(state)["extraction"]["max_chunk_chars"]
            errors: list[AppError] = []

            async def extract(document: dict[str, Any], text: str) -> tuple[list[dict[str, Any]], int]:
                chunk = first_chunk(document["document_id"], text, max_chars)
                if not chunk:
                    return [], 0
                variables = {
                    "chunk_content": untrusted(document["url"], chunk["text"]),
                    "chunk_count": 1,
                    "chunk_index": 1,
                    "document_title": untrusted(document["url"], document.get("title") or "(sans titre)"),
                    "document_url": document.get("final_url") or document["url"],
                    "entity_name": entity,
                    "heading_path": " > ".join(chunk["heading_path"]) or "(début du document)",
                    "location_hint": intake.get("location_hint") or "non précisé",
                }
                try:
                    agent = await run_agent("fact_extractor", variables, llm=self.d.llm, ctx=ctx)
                except AppError as exc:
                    errors.append(exc)
                    await self._warn(state, "gap_filler", exc)
                    return [], 0
                facts = [
                    builder.from_llm(item, document=document, chunk=chunk) for item in agent.data["facts"]
                ]
                kept = [f for f in facts if f is not None]
                return kept, len(facts) - len(kept)

            filler = GapFiller(
                cfg=cfg,
                limits=limits,
                max_calls=(self.d.guard.policy("gap_filler") or {}).get("max_calls") or 0,
                searchers=self.d.searchers,
                crawler=self.d.crawler,
                paths=paths,
                open_data=(
                    OpenDataService(
                        self.d.open_data,
                        {**get_settings().config["open_data"], "known_datasets": []},
                        max_datasets=1,
                    )
                    if self.d.open_data is not None
                    else None
                ),
            )
            result = await filler.run(
                project_id=project_id,
                entity_name=entity,
                location=intake.get("location_hint"),
                registry=registry,
                facts=self._facts(state),
                assets=inventory["assets"],
                crawled_urls=[u for d in documents for u in (d["url"], d.get("final_url")) if u],
                skipped_urls=plan.get("skipped") or [],
                extract=extract,
                ctx=ctx,
            )
            self.d.facts.add_many(result.facts)
            for document in result.documents:
                count = sum(f["evidence"][0]["document_id"] == document["document_id"] for f in result.facts)
                self.d.documents.upsert(
                    project_id,
                    {
                        **document,
                        "processing": {
                            **document["processing"],
                            "mechanical_extraction": "skipped",
                            "semantic_extraction": "done",
                            "chunks_created": 1,
                            "chunks_processed": 1,
                            "facts_extracted": count,
                            "skip_reason": "page ajoutée par le gap filler : extraction sémantique seule",
                        },
                    },
                )
                await self.d.events.publish(
                    state["run_id"],
                    "facts_extracted",
                    "gap_filler",
                    f"{count} fait(s) sur {document['url']}",
                    data={"document_id": document["document_id"], "facts": count},
                )
            self._add_extra_documents(state, [d["document_id"] for d in result.documents])
            for report in result.reports:
                self._save(state, "crawl_report", report)
            for source, row in result.open_data_rows:
                self._save(state, "crawl_report", self._source_report(state, source, [row], "open_data_api"))
            refs: dict[str, str] = {}
            if result.new_sources:
                # Jeux open data trouvés pour une lacune : nouvelle version du registre (sources ajoutées).
                updated = {**registry, "sources": registry["sources"] + result.new_sources}
                previous = registry["coverage"]
                updated["coverage"] = discovery_coverage(
                    updated,
                    queries_run=previous["queries_run"],
                    missing=[t for t in previous.get("source_types_missing", []) if t != "open_data"],
                    suggested=previous.get("next_suggested_queries", []),
                )
                refs["source_registry"] = self._save(state, "source_registry", updated)
                for source in result.new_sources:
                    self.d.sources.upsert(project_id, source)
                    await self.d.events.publish(
                        state["run_id"],
                        "source_discovered",
                        "gap_filler",
                        f"Source open_data : {source['domain']} (jeu trouvé pour une lacune)",
                        data={"source_id": source["source_id"], "url": source["url"]},
                    )
            action = cfg["unresolved_action"]
            atomic_write_json(
                self._gap_trace_path(state),
                {
                    **result.trace,
                    "unresolved_dna_gaps": [g.as_dna_gap(action) for g in result.remaining],
                    "unresolved_questions": [g.question for g in result.remaining if g.question],
                },
            )
            for exc in result.errors:
                await self._warn(state, "gap_filler", exc)
            if not result.initial:
                return NodeOutput(refs=refs, warnings=["aucune lacune critique"])
            warnings = [
                "lacunes critiques : " + ", ".join(g.label for g in result.initial),
                f"{len(result.facts)} fait(s) ajouté(s) sur {len(result.documents)} page(s)",
            ]
            if result.resolved:
                warnings.append("comblées : " + ", ".join(g.label for g in result.resolved))
            if result.remaining:
                warnings.append("restées explicites : " + ", ".join(g.label for g in result.remaining))
            return NodeOutput(refs=refs, warnings=warnings, errors=result.errors + errors)

        return await self._node(state, "gap_filler", body)

    def _gap_trace(self, state: PipelineState) -> dict[str, Any]:
        path = self._gap_trace_path(state)
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}

    def _unresolved_gaps(self, state: PipelineState) -> list[dict[str, Any]]:
        return self._gap_trace(state).get("unresolved_dna_gaps") or []

    async def _log_selection(self, state: PipelineState, node_id: str, selection: cb.Selection) -> None:
        """Règle et compteurs de la sélection de contexte : fichier du run + événement."""
        atomic_write_json(
            self._run_dir(state["run_id"]) / "context" / f"{node_id}.json",
            {
                "rule": selection.rule,
                "counts": selection.counts,
                "fact_ids": [f["fact_id"] for f in selection.facts],
                "aliases": {a: f for f, a in selection.aliases.items()},  # alias montré au modèle -> fact_id
            },
        )
        await self.d.events.publish(
            state["run_id"], "decision_explained", node_id, selection.summary(), data=selection.counts
        )

    # -- 3. compréhension ------------------------------------------------------------------------------------

    def _facts(self, state: PipelineState) -> list[dict[str, Any]]:
        return self.d.facts.query(state["project_id"])

    async def business_dna(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            agent = BusinessDnaAgent(self.d.llm, policy=self.d.guard.policy("business_dna"))
            outcome = await agent.run(
                DnaInputs(
                    project_id=state["project_id"],
                    intake=self._load(state, "project_intake"),
                    registry=self._load(state, "source_registry"),
                    facts=self._facts(state),
                    document_count=len(self._documents(state)),
                    unresolved_gaps=self._unresolved_gaps(state),
                    unresolved_questions=self._gap_trace(state).get("unresolved_questions") or [],
                ),
                self._ctx(state, "business_dna"),
                version=self._next_version(state["project_id"], "business_dna"),
            )
            await self._log_selection(state, "business_dna", outcome.selection)
            ref = self._save(state, "business_dna", outcome.artifact)
            return NodeOutput("business_dna", ref, outcome.artifact, warnings=outcome.warnings)

        return await self._node(state, "business_dna", body)

    async def _review(
        self, state: PipelineState, node_id: str, option: str, kind: str, target_type: str
    ) -> dict:
        async def body() -> NodeOutput:
            if not (state.get("options") or {}).get(option, False):
                return NodeOutput(warnings=["désactivé"], skipped=True)
            ref = state["refs"][kind]
            asked = await self._ask_once(state, node_id, ref, f"Relecture demandée : {ref}")
            decision = interrupt({"kind": node_id, "target_ref": ref})
            record, wait = await self._record_decision(state, node_id, target_type, ref, decision, asked)
            return NodeOutput(
                warnings=[]
                if record["decision"] == "approved"
                else [f"décision « {record['decision']} » enregistrée (patchs en P11)"],
                human_wait_ms=wait,
            )

        return await self._node(state, node_id, body)

    async def review_dna(self, state: PipelineState) -> dict:
        return await self._review(state, "review_dna", "review_dna", "business_dna", "business_dna")

    def _color_coverage(self, state: PipelineState, design: dict[str, Any], shots: list[str]) -> list[str]:
        """ADR-083 — corrige fond et couleur principale du thème d'après la part d'écran mesurée sur les
        captures du site (écran visible seulement : les pages entières sont dominées par les photos)."""
        colors = (design.get("mobile_theme") or {}).get("colors")
        folds = [p for p in shots if "_fold" in str(p)]
        if not colors or not folds:
            return []
        root = self._paths(state["project_id"]).root
        files = [p if Path(p).is_absolute() else root / p for p in folds]
        rules = get_settings().config["design_rules"]["color_coverage"]
        fixes = apply_coverage(colors, measure_coverage(files), rules)
        return [f"couleurs d'après la part d'écran : {f}" for f in fixes]

    async def brand_extraction(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            paths = self._paths(state["project_id"])
            documents = self._documents(state, official_only=True)  # charte : site officiel seul
            inventory = self._load(state, "asset_inventory")
            if self.d.brand_agent and documents:
                agent_out = await self._brand_with_agent(state, documents, inventory)
                if agent_out is not None:
                    return agent_out
            renderer_dir = paths.shots
            async with self.d.renderer_factory(renderer_dir) as renderer:
                outcome = await extract_brand_minimal(
                    project_id=state["project_id"],
                    version=self._next_version(state["project_id"], "brand_design"),
                    home_document=documents[0] if documents else None,
                    assets=inventory["assets"],
                    renderer=renderer,
                    ctx=self._ctx(state, "brand_extraction"),
                    paths=paths,
                    branding=self._branding(state),
                )
            for exc in outcome.errors:
                await self._warn(state, "brand_extraction", exc)
            outcome.warnings += self._color_coverage(state, outcome.brand, outcome.screenshots)
            ref = self._save(state, "brand_design", outcome.brand)
            return NodeOutput(
                "brand_design", ref, outcome.brand, warnings=outcome.warnings, errors=outcome.errors
            )

        return await self._node(state, "brand_extraction", body)

    async def _brand_with_agent(
        self, state: PipelineState, documents: list[dict[str, Any]], inventory: dict[str, Any]
    ) -> NodeOutput | None:
        """Charte P07 (Ylan) : styles calculés sur les pages clés, médias téléchargés et analysés,
        agent `brand` (vision) qui n'attribue que des rôles aux valeurs mesurées. None ⇒ repli sur la
        charte minimale (rendu refusé, aucune mesure, ou aucune couleur principale observée : le secours
        Firecrawl s'en charge)."""
        import httpx

        from app.core.security import UrlSafety

        paths = self._paths(state["project_id"])
        profile = self._profile_name(state)
        ctx = self._ctx(state, "brand_extraction")
        intake = self._load(state, "project_intake")
        registry = self._load(state, "source_registry")
        entity = intake.get("entity_name") or registry["entity_resolution"]["primary_name"]
        settings = get_settings()
        max_pages = settings.config["brand"]["pipeline"]["sample_pages"].get(profile, 1)
        pages = [SamplePage(d["url"], d["document_id"]) for d in documents if d.get("url")][:max_pages]
        async with self.d.renderer_factory(paths.shots) as renderer:
            sampler = ComputedStyleSampler(renderer, paths=paths, settings=settings, profile=profile)
            sample = await sampler.sample(pages, ctx)
        if not sample.measures:
            await self._warn(
                state,
                "brand_extraction",
                AppError(
                    ErrorCode.provider_error, "Agent brand : aucune page mesurée, charte minimale", True
                ),
            )
            return None
        tokens = sampler.derive_design_tokens(sample)
        by_doc = {d["document_id"]: d for d in documents}
        asset_pages = []
        for measure in sample.measures:
            doc = by_doc.get(measure.document_id)
            html = read_text(paths, doc["storage"]["html_path"]) if doc else None
            if html:
                asset_pages.append(
                    AssetPage(
                        measure.final_url, measure.document_id, html, [f["url"] for f in tokens.font_files]
                    )
                )
        domains = {
            src["domain"]
            for src in registry["sources"]
            if src.get("officiality") in ("confirmed_official", "likely_official")
        } or {urlsplit(documents[0]["url"]).hostname or ""}
        async with httpx.AsyncClient() as client:
            assets = await AssetInventoryService(
                paths=paths,
                official_domains=domains,
                client=client,
                settings=settings,
                url_safety=UrlSafety(),
                profile=profile,
            ).build(asset_pages, ctx, entity_name=entity)
        font_ids = {
            a["source_url"]: a["asset_id"] for a in assets.inventory["assets"] if a["asset_type"] == "font"
        }
        tokens = sampler.derive_design_tokens(sample, font_asset_ids=font_ids)
        agent = BrandAgent(self.d.llm, settings=settings, profile=profile)
        pipeline_cfg = settings.config["brand"]["pipeline"]
        agent.vision_calls_max = min(agent.vision_calls_max, pipeline_cfg["vision_calls"].get(profile, 1))
        result = await agent.run(
            BrandInputs(state["project_id"], entity, intake.get("organization_type"), sample, tokens, assets),
            ctx,
            version=self._next_version(state["project_id"], "brand_design"),
        )
        design = result.brand_design
        primary = design["mobile_theme"]["colors"].get("primary") or {}
        if primary.get("origin") != "observed" and self._branding(state) is not None:
            await self._warn(
                state,
                "brand_extraction",
                AppError(
                    ErrorCode.provider_error,
                    "Agent brand : aucune couleur principale observée, charte minimale (secours Firecrawl)",
                    True,
                ),
            )
            return None
        # inventaire enrichi : médias téléchargés et analysés (P07) + ceux de l'extraction mécanique non revus
        seen = {a["source_url"] for a in assets.inventory["assets"]}
        merged = {
            **assets.inventory,
            "assets": assets.inventory["assets"]
            + [a for a in inventory["assets"] if a["source_url"] not in seen],
        }
        for asset in assets.inventory["assets"]:
            self.d.assets.upsert(state["project_id"], asset)
        inventory_ref = self._save(state, "asset_inventory", merged)
        coverage_fixes = self._color_coverage(
            state, design, [p for m in sample.measures for p in m.screenshot_paths]
        )
        ref = self._save(state, "brand_design", design)
        warnings = [f"correction du service : {c}" for c in result.corrections[:10]] + coverage_fixes
        if result.fallback_used:
            warnings.append("charte produite sans IA (repli déterministe de l'agent brand)")
        warnings += [f"agent brand : {e.get('message')}" for e in result.errors[:3]]
        warnings += [f"média : {e.get('message')}" for e in assets.errors[:5]]
        return NodeOutput(
            "brand_design",
            ref,
            design,
            warnings=warnings,
            refs={"asset_inventory": inventory_ref},
        )

    async def mobile_strategy(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            agent = MobileStrategyAgent(self.d.llm, policy=self.d.guard.policy("mobile_strategy"))
            outcome = await agent.run(
                StrategyInputs(
                    project_id=state["project_id"],
                    intake=self._load(state, "project_intake"),
                    dna=self._load(state, "business_dna"),
                    dna_ref=state["refs"]["business_dna"],
                    registry=self._load(state, "source_registry"),
                    capabilities=CapabilityRegistry(self._load(state, "goodbarber_capabilities")),
                    facts=self._facts(state),
                ),
                self._ctx(state, "mobile_strategy"),
                version=self._next_version(state["project_id"], "mobile_strategy"),
            )
            await self._log_selection(state, "mobile_strategy", outcome.selection)
            ref = self._save(state, "mobile_strategy", outcome.artifact)
            return NodeOutput("mobile_strategy", ref, outcome.artifact, warnings=outcome.warnings)

        return await self._node(state, "mobile_strategy", body)

    async def content_architecture(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            paths = self._paths(state["project_id"])
            documents = self._documents(state)
            agent = ContentArchitectAgent(self.d.llm, policy=self.d.guard.policy("content_architecture"))
            outcome = await agent.run(
                ContentInputs(
                    project_id=state["project_id"],
                    intake=self._load(state, "project_intake"),
                    dna=self._load(state, "business_dna"),
                    strategy=self._load(state, "mobile_strategy"),
                    inventory=self._load(state, "asset_inventory"),
                    capabilities=CapabilityRegistry(self._load(state, "goodbarber_capabilities")),
                    facts=self._facts(state),
                    documents=documents,
                    texts={
                        d["document_id"]: read_text(paths, d["storage"]["markdown_path"]) for d in documents
                    },
                ),
                self._ctx(state, "content_architecture"),
                version=self._next_version(state["project_id"], "content_package"),
            )
            await self._log_selection(state, "content_architecture", outcome.selection)
            ref = self._save(state, "content_package", outcome.artifact)
            return NodeOutput("content_package", ref, outcome.artifact, warnings=outcome.warnings)

        return await self._node(state, "content_architecture", body)

    async def app_architect(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            dna = self._load(state, "business_dna")
            strategy = self._load(state, "mobile_strategy")
            brand = self._load(state, "brand_design")
            package = self._load(state, "content_package")
            inventory = self._load(state, "asset_inventory")
            registry = CapabilityRegistry(self._load(state, "goodbarber_capabilities"))
            all_facts = self._facts(state)
            facts = cb.select_facts(all_facts)
            contents = {c["content_id"]: c for c in package["items"]}
            known = converters.Known(
                facts={f["fact_id"] for f in facts},
                contents=set(contents),
                assets={a["asset_id"] for a in inventory["assets"]},
                features={f["feature_id"] for f in strategy["feature_recommendations"]},
            )
            # ADR-085 : images et catégorie par contenu (carrousel, fiche visuelle, mise en page)
            category = {
                cid: cat["label"]
                for cat in package.get("categories") or []
                for cid in cat.get("content_refs") or []
            }
            content_table = "\n".join(
                f"{c['content_id']} | {c['content_type']} | {c['origin_type']} | "
                f"{c['title']} | {c['summary'] or '—'} | {len(c.get('asset_refs') or [])} | "
                f"{category.get(c['content_id']) or '—'}"
                for c in package["items"]
            )
            strategy_summary = {
                "archetype": strategy["app_archetype"],
                "objectives": [(o["objective"], o["priority"]) for o in strategy["objectives"]],
                "features": [
                    (f["feature_id"], f["feature"], f["priority"], f["section_type_candidates"])
                    for f in strategy["feature_recommendations"]
                ],
            }
            variables = {
                "assets": untrusted("médias du site", cb.assets_table(inventory["assets"])),
                "content_items": untrusted("contenus préparés", content_table),
                "data_feeds": "(aucun flux en P04)",
                "entity_name": dna["entity"]["primary_name"],
                "facts_table": untrusted(
                    "faits extraits", cb.facts_table(facts, ("fact_id", "family", "predicate", "value"))
                ),
                "mobile_theme": describe_theme(brand),
                "section_type_support": registry.support_table(),
                "strategy_summary": untrusted("stratégie mobile", strategy_summary),
            }
            agent = await run_agent(
                "app_architect",
                variables,
                llm=self.d.llm,
                ctx=self._ctx(state, "app_architect"),
                semantic_check=lambda d: check_app_architect(d, known, registry),
            )
            version = self._next_version(state["project_id"], "app_blueprint")
            blueprint, decision, warnings = build_blueprint(
                agent.data,
                project_id=state["project_id"],
                version=version,
                known=known,
                registry=registry,
                refs=state["refs"],
                brand=brand,
                strategy=strategy,
                contents=contents,
                facts_available=len(all_facts),
                facts_sent=len(facts),
                selection_rule=cb.SELECTION_RULE,
                decision_version=self._next_version(state["project_id"], "final_decision_package"),
                assets=inventory["assets"],
                # ADR-085 : textes où une accroche « existing » doit se retrouver mot pour mot
                source_texts=[
                    *(str(f["value"]) for f in all_facts if isinstance(f.get("value"), str)),
                    *(e["quote"] for f in all_facts for e in f.get("evidence") or []),
                    *(c.get(k) or "" for c in package["items"] for k in ("title", "summary", "body")),
                ],
            )
            ref = self._save(state, "app_blueprint", blueprint)
            decision["app_blueprint_ref"] = ref
            decision_ref = self._save(state, "final_decision_package", decision)
            await self.d.events.publish(
                state["run_id"],
                "decision_explained",
                "app_architect",
                decision["decision_summary"][:500],
                artifact_ref=decision_ref,
            )
            return NodeOutput(
                "app_blueprint",
                ref,
                blueprint,
                refs={"final_decision_package": decision_ref},
                warnings=warnings + agent.violations[:10],
            )

        return await self._node(state, "app_architect", body)

    async def review_blueprint(self, state: PipelineState) -> dict:
        return await self._review(
            state, "review_blueprint", "review_blueprint", "app_blueprint", "app_blueprint"
        )

    # -- 4. GoodBarber ---------------------------------------------------------------------------------------

    async def sync_planner(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            blueprint = self._load(state, "app_blueprint")
            package = self._load(state, "content_package")
            registry = CapabilityRegistry(self._load(state, "goodbarber_capabilities"))
            paths = self._paths(state["project_id"])
            ctx = self._ctx(state, "sync_planner")
            warnings: list[str] = []
            errors: list[AppError] = []
            remote: list[dict[str, Any]] = []
            values: dict[str, dict[str, Any]] | None = None
            snapshot_path = None
            gateway = self.d.gateway_factory()
            try:  # lecture avant écriture : rubriques + valeurs de design (diff)
                remote = await gateway.list_sections(ctx)
                values = {}
                for function_id in VALUES_FUNCTION.values():
                    values[function_id] = flatten_values(await gateway.get_values(function_id, ctx))
                path = paths.structured / f"goodbarber_snapshot_{state['run_id']}.json"
                atomic_write_json(path, {"read_at": now_iso(), "sections": remote, "values": values})
                snapshot_path = paths.relative(path)
            except AppError as exc:  # la relecture avant écriture de l'exécuteur protège encore des doublons
                errors.append(exc)
                values = values or None
                warnings.append(f"État GoodBarber non relu ({exc.code.value}) : plan sans snapshot complet")
                await self._warn(state, "sync_planner", exc)
            finally:
                await gateway.aclose()
            planner = SyncPlanner(registry)
            draft = planner.build(
                project_id=state["project_id"],
                version=self._next_version(state["project_id"], "goodbarber_sync_plan"),
                blueprint=blueprint,
                blueprint_ref=state["refs"]["app_blueprint"],
                registry_ref=state["refs"]["goodbarber_capabilities"],
                contents={c["content_id"]: c for c in package["items"]},
                remote_sections=remote,
                snapshot_path=snapshot_path,
                remote_values=values,
                assets={
                    a["asset_id"]: a
                    for a in (
                        self._load(state, "asset_inventory")
                        if state["refs"].get("asset_inventory")
                        else {"assets": []}
                    )["assets"]
                },
            )
            if draft.pending:
                try:
                    agent = await run_sync_mapper(
                        llm=self.d.llm,
                        ctx=ctx,
                        registry=registry,
                        pending=draft.pending,
                        remote_sections=remote,
                        app_name=((values or {}).get(VALUES_FUNCTION[UPDATE_NAME]) or {}).get("app.name"),
                    )
                    planner.merge_agent(draft, agent.data)
                    warnings += agent.violations[:10]
                except AppError as exc:  # repli : les éléments restent en tâche manuelle (règles)
                    errors.append(exc)
                    warnings.append(f"sync_mapper indisponible ({exc.code.value}) : éléments laissés manuels")
                    await self._warn(state, "sync_planner", exc)
            plan = planner.finalize(draft)
            warnings += draft.warnings
            ref = self._save(state, "goodbarber_sync_plan", plan)
            invalid = [o["op_id"] for o in plan["operations"] if not o["arguments_valid"]]
            if invalid:
                warnings.append(f"Dry-run : {len(invalid)} opération(s) aux arguments invalides")
            s = plan["diff"]["summary"]
            await self.d.events.publish(
                state["run_id"],
                "decision_explained",
                "sync_planner",
                f"Dry-run GoodBarber : {s['create']} création(s), {s['update']} mise(s) à jour, "
                f"{s['unchanged']} inchangé(s), {s['manual']} action(s) manuelle(s), "
                f"{len(plan['rejected_proposals'])} proposition(s) rejetée(s)",
                artifact_ref=ref,
                data={**s, "rejected": len(plan["rejected_proposals"])},
            )
            return NodeOutput("goodbarber_sync_plan", ref, plan, warnings=warnings, errors=errors)

        return await self._node(state, "sync_planner", body)

    async def _ask_once(self, state: PipelineState, node_id: str, ref: str, message: str) -> str:
        """Publie `review_required` une seule fois par cible (le nœud est rejoué à la reprise) ; rend son
        ts."""
        for event in self.d.events.history(state["run_id"]):
            if event["type"] == "review_required" and event.get("artifact_ref") == ref:
                return event["ts"]
        event = await self.d.events.publish(
            state["run_id"], "review_required", node_id, message, artifact_ref=ref
        )
        return event["ts"]

    async def _record_decision(
        self, state: PipelineState, node_id: str, target_type: str, ref: str, decision: Any, asked_at: str
    ) -> tuple[dict[str, Any], int]:
        payload = decision if isinstance(decision, dict) else {"decision": str(decision)}
        value = payload.get("decision", "approved")
        record = {
            "schema_version": schema_version("validation-decision"),
            "decision_id": new_id("val"),
            "project_id": state["project_id"],
            "target_type": target_type,
            "target_ref": ref,
            "decision": value
            if value in ("approved", "rejected", "needs_changes", "deferred")
            else "rejected",
            "decided_by": {"kind": "human", "reviewer": payload.get("reviewer"), "policy_rule": None},
            "created_at": now_iso(),
            "comments": [str(c)[:500] for c in payload.get("comments", [])],
            "patches": [],
            "resulting_version": None,
            "resume_node": node_id,
        }
        errors = validate("validation-decision", record)
        if errors:
            raise AppError(
                ErrorCode.schema_validation, "validation-decision invalide : " + " ; ".join(errors[:3])
            )
        with self.d.sessions.begin() as session:
            session.add(
                ValidationDecisionRow(
                    decision_id=record["decision_id"], project_id=state["project_id"], data=record
                )
            )
        asked = datetime.strptime(asked_at, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=UTC)
        wait = max(int((datetime.now(UTC) - asked).total_seconds() * 1000), 0)
        await self.d.events.publish(
            state["run_id"],
            "review_resolved",
            node_id,
            f"Décision : {record['decision']}",
            artifact_ref=ref,
            data={"decision": record["decision"], "decision_id": record["decision_id"]},
        )
        return record, wait

    async def sync_approval(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            ref = state["refs"]["goodbarber_sync_plan"]
            plan = self.d.store.load(ref, state["project_id"])
            if plan["status"] != "awaiting_approval":
                return NodeOutput(
                    warnings=[f"Plan {plan['status']} : synchronisation non proposée"],
                    state={"approval": None},
                )
            asked = await self._ask_once(
                state,
                "sync_approval",
                ref,
                f"Approbation requise : {len(plan['operations'])} opération(s) GoodBarber",
            )
            decision = interrupt(
                {
                    "kind": "sync_approval",
                    "plan_ref": ref,
                    "operations": len(plan["operations"]),
                    "manual_tasks": len(plan["manual_checklist"]),
                }
            )
            record, wait = await self._record_decision(
                state, "sync_approval", "goodbarber_sync_plan", ref, decision, asked
            )
            refs: dict[str, str] = {}
            if record["decision"] == "approved":
                approved = {
                    **plan,
                    "version": self._next_version(state["project_id"], "goodbarber_sync_plan"),
                    "status": "approved",
                    "approval": {"validation_decision_ref": record["decision_id"]},
                    "operations": [{**o, "status": "approved"} for o in plan["operations"]],
                }
                refs["goodbarber_sync_plan"] = self._save(
                    state, "goodbarber_sync_plan", approved, status="approved"
                )
            return NodeOutput(
                "validation_decision",
                None,
                record,
                refs=refs,
                human_wait_ms=wait,
                warnings=[] if record["decision"] == "approved" else ["synchronisation refusée"],
                state={
                    "approval": record,
                    "status": "running" if record["decision"] == "approved" else "rejected",
                },
            )

        return await self._node(state, "sync_approval", body)

    async def goodbarber_sync(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            plan = self._load(state, "goodbarber_sync_plan")
            paths = self._paths(state["project_id"])
            gateway = self.d.gateway_factory()

            async def on_event(op: dict[str, Any]) -> None:
                await self.d.events.publish(
                    state["run_id"],
                    "sync_operation",
                    "goodbarber_sync",
                    f"{op['tool']} → {op['status']}",
                    data=op,
                )

            try:
                executor = SyncExecutor(
                    gateway=gateway, sessions=self.d.sessions, paths=paths, project_id=state["project_id"]
                )
                done = await executor.execute(plan, self._ctx(state, "goodbarber_sync"), on_event)
            finally:
                await gateway.aclose()
            done["version"] = self._next_version(state["project_id"], "goodbarber_sync_plan")
            ref = self._save(state, "goodbarber_sync_plan", done, status="approved")
            failed = [o for o in done["operations"] if o["status"] in ("failed", "skipped")]
            errors = [
                AppError(
                    ErrorCode(o["result"]["error_code"])
                    if o["result"].get("error_code") in ErrorCode._value2member_map_
                    else ErrorCode.provider_error,
                    f"{o['tool_name']} ({o['target_element']}) : {o['result'].get('error_message')}",
                    False,
                    "goodbarber",
                )
                for o in failed
            ]
            return NodeOutput(
                "goodbarber_sync_plan",
                ref,
                done,
                errors=errors,
                warnings=[f"{executor.writes} écriture(s) envoyée(s)"],
            )

        return await self._node(state, "goodbarber_sync", body)

    # -- 5. contrôle et rapport -----------------------------------------------------------------------------

    async def _capture_preview(self, state: PipelineState, plan: dict[str, Any] | None) -> dict[str, Any]:
        if not (state.get("options") or {}).get("capture_preview", True):
            return {"note": "capture désactivée"}
        if not plan or plan["status"] not in ("verified", "partially_synced"):
            return {"note": "aucune synchronisation exécutée : pas d'aperçu à capturer"}
        paths = self._paths(state["project_id"])
        ctx = self._ctx(state, "qa")
        gateway = self.d.gateway_factory()
        try:
            link = await gateway.preview_link(ctx)
        finally:
            await gateway.aclose()
        if not link:
            return {"note": "lien d'aperçu indisponible"}
        async with self.d.renderer_factory(paths.shots / f"preview_{state['run_id']}") as renderer:
            render = await renderer.render(
                link, ctx=ctx, viewport="mobile", screenshot=True, computed_styles=[]
            )
        # Le lien (jeton) n'est ni stocké ni journalisé : seules les captures sont gardées.
        return {
            "screenshot_paths": [
                paths.relative(Path(p)) if Path(p).is_relative_to(paths.root) else p
                for p in render.screenshot_paths
            ],
            "captured_at": now_iso(),
        }

    async def qa(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            refs = state.get("refs") or {}
            blueprint = self._load(state, "app_blueprint") if "app_blueprint" in refs else None
            plan = self._load(state, "goodbarber_sync_plan") if "goodbarber_sync_plan" in refs else None
            package = self._load(state, "content_package") if "content_package" in refs else {"items": []}
            inventory = self._load(state, "asset_inventory") if "asset_inventory" in refs else {"assets": []}
            facts = self._facts(state)
            errors: list[AppError] = []
            try:
                preview = await self._capture_preview(state, plan)
            except AppError as exc:
                errors.append(exc)
                await self._warn(state, "qa", exc)
                preview = {"note": f"capture impossible ({exc.code.value})"}
            if preview.get("screenshot_paths"):
                await self.d.events.publish(
                    state["run_id"],
                    "preview_updated",
                    "qa",
                    "Aperçu GoodBarber capturé",
                    data={"screenshots": len(preview["screenshot_paths"])},
                )
            coverage = {
                "sources": len(self._load(state, "source_registry")["sources"])
                if "source_registry" in refs
                else 0,
                "documents": len(self._documents(state)) if "crawl_report" in refs else 0,
                "facts": len(facts),
                "facts_observed": sum(f["fact_kind"] == "observed" for f in facts),
                "facts_inferred": sum(f["fact_kind"] == "inferred" for f in facts),
                "facts_without_verified_quote": sum(
                    f["fact_kind"] == "observed" and not all(e["quote_verified"] for e in f["evidence"])
                    for f in facts
                ),
                "assets": len(inventory["assets"]),
                "assets_unknown_rights_used": 0,
                "generated_content_items": sum(
                    c["origin_type"] == "generated_proposal" for c in package["items"]
                ),
                "unprocessed_items": 0,
            }
            report = run_qa(
                project_id=state["project_id"],
                run_id=state["run_id"],
                blueprint=blueprint,
                blueprint_ref=refs.get("app_blueprint"),
                plan=plan,
                plan_ref=refs.get("goodbarber_sync_plan"),
                brand=self._load(state, "brand_design") if "brand_design" in refs else None,
                content_package=package if "content_package" in refs else None,
                facts=facts,
                assets=inventory["assets"],
                sources=self._load(state, "source_registry")["sources"] if "source_registry" in refs else [],
                coverage=coverage,
                preview=preview,
                cost_spent=self.d.cost.known_cost(state["run_id"]),
                cost_limit=self._profile(state)["run"]["max_cost_usd"],
            )
            ref = self._save(state, "qa_report", report)
            await self.d.events.publish(
                state["run_id"],
                "decision_explained",
                "qa",
                f"Application Readiness Score : {report['readiness_score']}",
                data={
                    "readiness_score": report["readiness_score"],
                    **{f"score_{a['axis_id']}": a["score"] for a in report["axis_scores"]},
                },
            )
            return NodeOutput(
                "qa_report",
                ref,
                report,
                errors=errors,
                warnings=[c["message"] for c in report["checks"] if c["status"] == "failed"],
            )

        return await self._node(state, "qa", body)

    async def report(self, state: PipelineState) -> dict:
        async def body() -> NodeOutput:
            refs = state.get("refs") or {}
            run_id = state["run_id"]
            self.d.cost.finish_run(run_id)
            # L'étape « report » elle-même n'est pas encore close : elle apparaît avec sa durée partielle.
            metrics = run_metrics(self.d.cost.snapshot(run_id))
            ref = self._save(state, "run_metrics", metrics)
            markdown = markdown_report(
                intake=self._load(state, "project_intake"),
                refs={**refs, "run_metrics": ref},
                blueprint=self._load(state, "app_blueprint") if "app_blueprint" in refs else None,
                plan=self._load(state, "goodbarber_sync_plan") if "goodbarber_sync_plan" in refs else None,
                qa=self._load(state, "qa_report") if "qa_report" in refs else None,
                metrics=metrics,
                warnings=state.get("warnings") or [],
            )
            path = self._run_dir(run_id) / "report.md"
            path.write_text(markdown, encoding="utf-8")
            await self.d.events.publish(
                run_id,
                "cost_update",
                "report",
                "Coûts du run",
                data={"cost_usd": metrics["totals"]["cost_usd"], "llm_calls": metrics["totals"]["llm_calls"]},
            )
            return NodeOutput(
                "run_metrics",
                ref,
                metrics,
                state={"status": state.get("status") if state.get("status") == "rejected" else "completed"},
            )

        return await self._node(state, "report", body)
