"""CrawlService — version minimale P04 : scrape Firecrawl des pages planifiées, stockage du corpus brut.

Chaque page produit soit un `source-document` (HTML, Markdown et métadonnées sur disque, jamais supprimés),
soit une ligne d'échec du `crawl-report` (motif obligatoire). Un échec de page n'arrête pas la collecte.
P05 ajoute Playwright pour les pages JS, Crawl4AI en secours et la reprise sur cache.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
from dataclasses import dataclass, field
from typing import Any

from app.contracts.schema_registry import schema_version
from app.core.errors import AppError, ErrorCode
from app.core.ids import new_id
from app.providers.base import Crawler, ProviderCallContext
from app.services.crawl_plan import PlannedPage
from app.services.intake import now_iso
from app.storage.files import ProjectPaths, atomic_write_bytes, atomic_write_json


@dataclass
class CrawlOutcome:
    report: dict[str, Any]
    documents: list[dict[str, Any]] = field(default_factory=list)
    errors: list[AppError] = field(default_factory=list)


def _page_status(error: AppError) -> str:
    return "blocked" if error.code in (ErrorCode.blocked_by_site, ErrorCode.policy_denied) else "failed"


async def crawl_pages(
    project_id: str,
    source: dict[str, Any],
    pages: list[PlannedPage],
    *,
    crawler: Crawler,
    ctx: ProviderCallContext,
    paths: ProjectPaths,
    discovered_urls: int,
    unvisited: list[dict[str, str]],
    metadata_only: bool = False,
    concurrency: int = 1,
) -> CrawlOutcome:
    """`metadata_only` (réseaux sociaux) : seules les métadonnées Open Graph et les liens sont gardés pour
    l'extraction ; le HTML brut est conservé tel quel, sans forcer l'accès au contenu."""
    started = now_iso()
    rows: list[dict[str, Any]] = []
    outcome = CrawlOutcome(report={})
    # lectures en parallèle (plafond `crawling.max_concurrency`), traitement ensuite dans l'ordre du plan
    semaphore = asyncio.Semaphore(max(1, concurrency))

    async def fetch(page: PlannedPage) -> Any:
        async with semaphore:
            try:
                return await crawler.scrape(page.url, ctx=ctx)
            except AppError as exc:
                return exc

    fetched = await asyncio.gather(*(fetch(p) for p in pages))
    for depth_rank, (page, result) in enumerate(zip(pages, fetched, strict=True)):
        row: dict[str, Any] = {
            "url": page.url,
            "document_id": None,
            "depth": 0 if depth_rank == 0 else 1,
            "priority_score": page.score,
            "reason": page.reason,
            "warnings": [],
        }
        if isinstance(result, AppError):
            exc = result
            outcome.errors.append(exc)
            rows.append(
                {**row, "status": _page_status(exc), "http_status": None, "reason": exc.message[:300]}
            )
            continue
        document_id = new_id("doc")
        html = (result.html or "").encode("utf-8")
        markdown = result.markdown or ""
        if metadata_only:
            meta = result.metadata or {}
            title = meta.get("og:title") or meta.get("title")
            summary = meta.get("og:description") or meta.get("description")
            parts = [f"# {title}" if isinstance(title, str) else None, summary]
            markdown = "\n\n".join(p for p in parts if isinstance(p, str))
        raw_path = paths.raw / f"{document_id}.html"
        md_path = paths.md / f"{document_id}.md"
        meta_path = paths.structured / f"{document_id}.metadata.json"
        atomic_write_bytes(raw_path, html)
        atomic_write_bytes(md_path, markdown.encode("utf-8"))
        atomic_write_json(
            meta_path, {"url": result.final_url, "metadata": result.metadata, "links": result.links}
        )
        metadata = result.metadata or {}
        title = metadata.get("title") or metadata.get("og:title") or page.title
        warnings = [] if markdown.strip() else ["page sans texte exploitable (markdown vide)"]
        document = {
            "schema_version": schema_version("source-document"),
            "document_id": document_id,
            "project_id": project_id,
            "source_id": source["source_id"],
            "url": page.url,
            "canonical_url": None,
            "final_url": result.final_url,
            "redirect_chain": [],
            "document_type": "webpage",
            "title": title if isinstance(title, str) else None,
            "language": metadata.get("language") if isinstance(metadata.get("language"), str) else None,
            "retrieved_at": now_iso(),
            "published_at": None,
            "modified_at": None,
            "http_status": result.status_code,
            "content_type": metadata.get("contentType")
            if isinstance(metadata.get("contentType"), str)
            else None,
            "content_hash": hashlib.sha256(html).hexdigest(),
            "byte_size": len(html),
            "storage": {
                "raw_path": paths.relative(raw_path),
                "html_path": paths.relative(raw_path),
                "markdown_path": paths.relative(md_path),
                "text_path": None,
                "structured_data_path": paths.relative(meta_path),
                "computed_styles_path": None,
                "screenshot_paths": [],
                "asset_ids": [],
            },
            "status": "stored",
            "processing": {"mechanical_extraction": "pending", "semantic_extraction": "pending"},
            "warnings": warnings,
        }
        outcome.documents.append(document)
        rows.append(
            {
                **row,
                "document_id": document_id,
                "status": "crawled",
                "http_status": result.status_code,
                "duration_ms": result.duration_ms,
                "warnings": warnings,
            }
        )
    stored = sum(r["status"] == "crawled" for r in rows)
    failed = sum(r["status"] == "failed" for r in rows)
    blocked = sum(r["status"] == "blocked" for r in rows)
    reasons = sorted({u["reason"] for u in unvisited})
    outcome.report = {
        "schema_version": schema_version("crawl-report"),
        "project_id": project_id,
        "source_id": source["source_id"],
        "started_at": started,
        "finished_at": now_iso(),
        "crawler": "firecrawl",
        "pages": rows,
        "coverage": {
            "discovered_urls": discovered_urls,
            "attempted_urls": len(rows),
            "stored_documents": stored,
            "failed_urls": failed,
            "blocked_urls": blocked,
            "unvisited_urls": len(unvisited),
            "unvisited_reasons": reasons,
        },
        "limits_hit": ["max_pages_per_domain"] if any("limite" in u["reason"] for u in unvisited) else [],
        "overall_status": "failed"
        if stored == 0
        else ("completed" if not (failed or blocked) else "completed_with_warnings"),
    }
    return outcome


def read_text(paths: ProjectPaths, relative: str | None) -> str:
    if not relative:
        return ""
    path = paths.root / relative
    return path.read_text(encoding="utf-8") if path.exists() else ""


def read_json(paths: ProjectPaths, relative: str | None) -> dict[str, Any]:
    text = read_text(paths, relative)
    return json.loads(text) if text else {}
