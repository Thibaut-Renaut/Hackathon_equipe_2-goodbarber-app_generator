"""OpenDataService (P05) : jeux open data liés à l'entité, sur data.corsica (Data Fair), sans IA.

Candidats : jeux connus (`config/open_data.json`) + recherche catalogue `q=<nom de l'entité>`.
Correspondance déterministe :
- jeu CONSACRÉ à l'entité (nom normalisé dans le titre ou la description) : ses lignes sont reprises
  (plafond `max_lines`) ;
- sinon recherche de lignes `q=<nom>` puis filtre : le nom normalisé doit figurer dans une valeur de la ligne
  (bonus si la commune indiquée y figure aussi).
Chaque jeu retenu devient une source `open_data` (portail, id, licence, URL d'API, requête) et ses lignes un
document `open_data_record` (JSON brut + rendu Markdown pour l'extraction). Licence toujours conservée.
"""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any

from app.contracts.schema_registry import schema_version
from app.core.errors import AppError
from app.core.ids import new_id
from app.providers.base import ProviderCallContext
from app.services.intake import now_iso
from app.storage.files import ProjectPaths, atomic_write_bytes, atomic_write_json

_HTML = re.compile(r"<[^>]+>")


def norm(text: Any) -> str:
    value = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", value).strip()


def _license(dataset: dict[str, Any]) -> str | None:
    lic = dataset.get("license")
    if isinstance(lic, dict):
        return lic.get("title") or lic.get("href")
    return lic if isinstance(lic, str) else None


@dataclass
class OpenDataMatch:
    source: dict[str, Any]
    rows: list[dict[str, Any]]
    dataset: dict[str, Any]
    match: str  # dataset_about_entity | rows_matching_name


@dataclass
class OpenDataOutcome:
    matches: list[OpenDataMatch] = field(default_factory=list)
    errors: list[AppError] = field(default_factory=list)
    examined: list[dict[str, Any]] = field(default_factory=list)


class OpenDataService:
    def __init__(
        self, client: Any, config: dict[str, Any], *, max_datasets: int, max_lines: int = 100
    ) -> None:
        self.client = client
        self.portal = config["portals"][0]
        self.known = [d for d in config.get("known_datasets", []) if d["portal"] == self.portal["id"]]
        self.max_datasets = max_datasets
        self.max_lines = max_lines

    async def find(
        self,
        entity_name: str,
        location_hint: str | None,
        ctx: ProviderCallContext,
        *,
        search_query: str | None = None,
        exclude_datasets: frozenset[str] = frozenset(),
    ) -> OpenDataOutcome:
        """`search_query` (gap filler, P08) : requête de recherche des jeux à la place du nom ; la
        correspondance des lignes reste la même (nom normalisé de l'entité). `exclude_datasets` : jeux
        déjà au registre, écartés avant toute lecture de lignes."""
        outcome = OpenDataOutcome()
        base = self.portal["base_url"]
        name = norm(entity_name)
        commune = norm((location_hint or "").split(",")[0])
        candidates: dict[str, dict[str, Any]] = {}
        try:
            for dataset in await self.client.search_datasets(base, search_query or entity_name, 8, ctx):
                if dataset["id"] not in exclude_datasets:
                    candidates.setdefault(dataset["id"], dataset)
        except AppError as exc:
            outcome.errors.append(exc)
        for known in self.known:
            candidates.setdefault(
                known["dataset_id"],
                {"id": known["dataset_id"], "title": known["title"], "license": known.get("license")},
            )
        for dataset in list(candidates.values())[: self.max_datasets * 2 + len(self.known)]:
            if len(outcome.matches) >= self.max_datasets:
                break
            about = name and name in norm(dataset.get("title")) + " " + norm(
                _HTML.sub(" ", dataset.get("description") or "")
            )
            try:
                if about:
                    page = await self.client.lines(base, dataset["id"], q=None, size=self.max_lines, ctx=ctx)
                    rows = page["results"]
                    query = None
                else:
                    page = await self.client.lines(base, dataset["id"], q=entity_name, size=10, ctx=ctx)
                    rows = [
                        r for r in page["results"] if name and name in norm(" ".join(map(str, r.values())))
                    ]
                    if commune:
                        rows.sort(key=lambda r: commune not in norm(" ".join(map(str, r.values()))))
                    query = entity_name
            except AppError as exc:
                outcome.errors.append(exc)
                continue
            outcome.examined.append(
                {"dataset_id": dataset["id"], "title": dataset.get("title"), "rows": len(rows)}
            )
            if not rows:
                continue
            rows = [{k: v for k, v in r.items() if not k.startswith("_")} for r in rows]
            outcome.matches.append(
                OpenDataMatch(
                    self._source(dataset, query, about=bool(about), total=page.get("total")),
                    rows,
                    dataset,
                    "dataset_about_entity" if about else "rows_matching_name",
                )
            )
        return outcome

    def _source(
        self, dataset: dict[str, Any], query: str | None, *, about: bool, total: Any
    ) -> dict[str, Any]:
        api_url = f"{self.portal['base_url']}/datasets/{dataset['id']}/lines"
        title = dataset.get("title") or dataset["id"]
        return {
            "source_id": new_id("src"),
            "url": api_url,
            "alternate_urls": [],
            "canonical_url": None,
            "domain": "data.corsica",
            "display_name": title[:200],
            "source_type": "open_data",
            "discovery_method": "open_data_portal",
            "discovery_query": query,
            "officiality": "third_party",
            "officiality_evidence": None,
            "status": "qualified",
            "relevance": 0.8 if about else 0.6,
            "relevance_reason": (
                f"Jeu public consacré à l'entité ({total} lignes)"
                if about
                else "Lignes du jeu public mentionnant le nom de l'entité"
            ),
            "entity_match_confidence": 0.9 if about else 0.6,
            "crawl_priority": 3,
            "access_limitations": [],
            "open_data": {
                "portal": f"{self.portal['label']} (Data Fair)",
                "dataset_id": dataset["id"],
                "dataset_title": title,
                "license": _license(dataset),
                "api_url": api_url,
                "match_query": query,
            },
            "last_seen_at": now_iso(),
            "notes": [],
        }


def records_document(
    project_id: str, match: OpenDataMatch, paths: ProjectPaths
) -> tuple[dict[str, Any], dict[str, Any]]:
    """(source-document `open_data_record`, ligne de crawl-report) pour les lignes d'un jeu."""
    document_id = new_id("doc")
    od = match.source["open_data"]
    raw = json.dumps({"dataset": od, "rows": match.rows}, ensure_ascii=False, indent=2).encode("utf-8")
    columns = list(dict.fromkeys(k for row in match.rows for k in row if k not in ("shape", "geo_shape")))[:8]
    lines = [
        f"# {od['dataset_title']}",
        "",
        f"Jeu de données public : {od['portal']} — licence : {od['license'] or 'non indiquée'}.",
        "",
        "| " + " | ".join(columns) + " |",
        "|" + "---|" * len(columns),
    ]
    for row in match.rows:
        cells = [str(row.get(c, "")).replace("|", "/").replace("\n", " ")[:120] for c in columns]
        lines.append("| " + " | ".join(cells) + " |")
    markdown = "\n".join(lines) + "\n"
    raw_path = paths.raw / f"{document_id}.json"
    md_path = paths.md / f"{document_id}.md"
    meta_path = paths.structured / f"{document_id}.metadata.json"
    atomic_write_bytes(raw_path, raw)
    atomic_write_bytes(md_path, markdown.encode("utf-8"))
    atomic_write_json(
        meta_path, {"url": od["api_url"], "metadata": {"title": od["dataset_title"]}, "links": []}
    )
    document = {
        "schema_version": schema_version("source-document"),
        "document_id": document_id,
        "project_id": project_id,
        "source_id": match.source["source_id"],
        "url": od["api_url"],
        "canonical_url": None,
        "final_url": od["api_url"],
        "redirect_chain": [],
        "document_type": "open_data_record",
        "title": od["dataset_title"],
        "language": "fr",
        "retrieved_at": now_iso(),
        "published_at": None,
        "modified_at": None,
        "http_status": 200,
        "content_type": "application/json",
        "content_hash": hashlib.sha256(raw).hexdigest(),
        "byte_size": len(raw),
        "storage": {
            "raw_path": paths.relative(raw_path),
            "html_path": None,
            "markdown_path": paths.relative(md_path),
            "text_path": None,
            "structured_data_path": paths.relative(meta_path),
            "computed_styles_path": None,
            "screenshot_paths": [],
            "asset_ids": [],
        },
        "status": "stored",
        "processing": {
            "mechanical_extraction": "skipped",
            "semantic_extraction": "pending",
            "skip_reason": "jeu open data : pas de HTML (extraction sémantique sur le rendu Markdown)",
        },
        "warnings": [],
    }
    row = {
        "url": od["api_url"],
        "document_id": document_id,
        "status": "crawled",
        "http_status": 200,
        "depth": 0,
        "priority_score": match.source["relevance"],
        "reason": f"{len(match.rows)} ligne(s) — {match.match}",
        "duration_ms": None,
        "warnings": [],
    }
    return document, row
