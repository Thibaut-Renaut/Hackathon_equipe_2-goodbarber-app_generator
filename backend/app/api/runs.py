"""API des runs (P04) : projets, démarrage, état, événements (SSE), approbation, artefacts.

POST /api/projects                                   intake → {project_id, intake_ref}
POST /api/runs                                       démarre un run en tâche de fond → {run_id}
GET  /api/runs/{run_id}                              état (awaiting_approval, refs, interruption…)
GET  /api/runs/{run_id}/events                       SSE ; reprise via l'en-tête Last-Event-ID (= seq)
GET  /api/runs/{run_id}/events/history               événements déjà publiés (?after=seq)
POST /api/runs/{run_id}/approve                      décision humaine sur l'interruption en cours
GET  /api/projects/{project_id}/artifacts/{kind}/latest   dernière version d'un artefact
GET  /api/platforms                                  plateformes excluables (menu « ne pas chercher sur »)
Aucune écriture GoodBarber sans passage par /approve (interrupt LangGraph). Erreurs : codes de agent-result.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field, model_validator

from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.graph.build import NODE_ORDER
from app.graph.runner import PipelineRunner
from app.services.crawl import read_text
from app.storage.files import ProjectPaths

DEMO_PAGE = Path(__file__).resolve().parents[1] / "static" / "demo.html"

_STATUS = {
    ErrorCode.not_found: 404,
    ErrorCode.schema_validation: 422,
    ErrorCode.policy_denied: 403,
    ErrorCode.ssrf_blocked: 400,
}


class ProjectIn(BaseModel):
    url: str | None = Field(default=None, min_length=8, max_length=2000)  # facultatif : recherche par nom
    name: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    location_hint: str | None = Field(default=None, max_length=200)
    country: str | None = Field(default=None, max_length=2)
    language: str | None = Field(default=None, max_length=10)
    profile: Literal["demo", "full"] = "demo"
    autonomy: Literal["review_before_sync", "review_each_stage", "auto"] = "review_before_sync"

    @model_validator(mode="after")
    def _url_or_name(self) -> ProjectIn:
        if not self.url and not (self.name or "").strip():
            raise ValueError("url ou name requis (sans site, la recherche se fait par le nom)")
        return self


class RunIn(BaseModel):
    project_id: str
    gap_filler: bool = True
    review_blueprint: bool = False
    capture_preview: bool = True
    until: str | None = Field(default=None, description="arrêter après ce nœud (ex. brand_extraction)")
    excluded_platforms: list[str] = Field(
        default_factory=list, max_length=50, description="domaines exclus de la recherche (ex. youtube.com)"
    )


class DecisionIn(BaseModel):
    decision: Literal["approved", "rejected", "needs_changes", "deferred"]
    reviewer: str | None = Field(default=None, max_length=100)
    comments: list[str] = Field(default_factory=list, max_length=20)


def _http(exc: AppError) -> HTTPException:
    return HTTPException(_STATUS.get(exc.code, 500), detail=exc.to_dict())


def build_router() -> APIRouter:
    router = APIRouter(prefix="/api")
    tasks: set[asyncio.Task[Any]] = set()

    def runner(request: Request) -> PipelineRunner:
        return request.app.state.runner

    def spawn(coro: Any) -> None:
        task = asyncio.create_task(coro)
        tasks.add(task)
        task.add_done_callback(tasks.discard)

    @router.post("/projects", status_code=201)
    def create_project(body: ProjectIn, request: Request) -> dict[str, str]:
        try:
            project_id, ref = runner(request).create_project(
                url=body.url,
                name=body.name,
                profile=body.profile,
                description=body.description,
                location_hint=body.location_hint,
                country=body.country,
                language=body.language,
                autonomy=body.autonomy,
            )
        except AppError as exc:
            raise _http(exc) from exc
        return {"project_id": project_id, "intake_ref": ref}

    @router.post("/runs", status_code=202)
    async def start_run(body: RunIn, request: Request) -> dict[str, str]:
        r = runner(request)
        if body.until is not None and body.until not in NODE_ORDER:
            raise HTTPException(
                422,
                detail={
                    "code": "schema_validation",
                    "retryable": False,
                    "message": f"until inconnu : {body.until}",
                },
            )
        try:
            run_id, state, until = await r.prepare(
                body.project_id,
                options={
                    "gap_filler": body.gap_filler,
                    "review_blueprint": body.review_blueprint,
                    "capture_preview": body.capture_preview,
                    "until": body.until,
                    "excluded_platforms": [d.strip().lower() for d in body.excluded_platforms if d.strip()],
                },
            )
        except AppError as exc:
            raise _http(exc) from exc
        spawn(r.drive(run_id, state, until))
        return {"run_id": run_id}

    @router.get("/platforms")
    def platforms() -> dict[str, list[str]]:
        """Plateformes connues par type (config/crawl.json) : le front en fait des cases à décocher."""
        return get_settings().config["crawl"].get("outbound_platforms", {})

    @router.get("/runs/{run_id}")
    async def get_run(run_id: str, request: Request) -> dict[str, Any]:
        try:
            return (await runner(request).status(run_id)).to_dict()
        except AppError as exc:
            raise _http(exc) from exc

    @router.get("/runs/{run_id}/events/history")
    def history(run_id: str, request: Request, after: int = 0) -> list[dict[str, Any]]:
        return runner(request).deps.events.history(run_id, after)

    @router.get("/runs/{run_id}/events")
    async def stream(
        run_id: str, request: Request, last_event_id: str | None = Header(default=None)
    ) -> StreamingResponse:
        try:
            last_seq = int(last_event_id or 0)
        except ValueError:
            last_seq = 0
        bus = runner(request).deps.events

        async def events() -> AsyncIterator[str]:
            async for event in bus.subscribe(run_id, last_seq):
                if await request.is_disconnected():
                    return
                yield f"id: {event['seq']}\nevent: {event['type']}\ndata: {json.dumps(event, ensure_ascii=False)}\n\n"  # noqa: E501

        return StreamingResponse(
            events(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @router.post("/runs/{run_id}/approve", status_code=202)
    async def approve(run_id: str, body: DecisionIn, request: Request) -> dict[str, Any]:
        r = runner(request)
        try:
            status = await r.status(run_id)
        except AppError as exc:
            raise _http(exc) from exc
        if status.status != "awaiting_approval":
            raise HTTPException(
                409,
                detail={
                    "code": "not_found",
                    "message": f"Aucune décision attendue (statut : {status.status})",
                    "retryable": False,
                },
            )
        spawn(r.resume(run_id, body.model_dump()))
        return {"run_id": run_id, "decision": body.decision, "interrupt": status.interrupt}

    @router.post("/runs/{run_id}/resume", status_code=202)
    async def resume(run_id: str, request: Request) -> dict[str, Any]:
        """Reprend un run arrêté (échec d'une étape) depuis son dernier checkpoint : les étapes déjà faites ne
        sont pas rejouées. Refusé si le run attend une approbation (route approve) ou tourne déjà."""
        r = runner(request)
        try:
            status = await r.status(run_id)
        except AppError as exc:
            raise _http(exc) from exc
        if status.status not in ("stopped", "failed"):
            raise HTTPException(
                409,
                detail={
                    "code": "not_found",
                    "message": f"Rien à reprendre (statut : {status.status})",
                    "retryable": False,
                },
            )
        spawn(r.resume(run_id))
        return {"run_id": run_id, "resumed": True}

    @router.get("/projects/{project_id}/artifacts/{kind}/latest")
    def latest_artifact(project_id: str, kind: str, request: Request) -> dict[str, Any]:
        store = runner(request).deps.store
        try:
            ref = store.latest(project_id, kind)
            if ref is None:
                raise AppError(ErrorCode.not_found, f"Aucun artefact {kind} pour {project_id}", False)
            return {"ref": ref, "status": store.status(ref, project_id), "data": store.load(ref, project_id)}
        except AppError as exc:
            raise _http(exc) from exc

    @router.get("/runs/{run_id}/export")
    async def export(run_id: str, request: Request, markdown: bool = True) -> dict[str, Any]:
        """Tout ce que le run a collecté, en un JSON : sources, pages (markdown), faits prouvés,
        médias, charte et artefacts. Destiné à l'agent du front ; aucune donnée secrète
        (le lien d'aperçu n'est jamais stocké)."""
        r = runner(request)
        try:
            status = await r.status(run_id)
        except AppError as exc:
            raise _http(exc) from exc
        pid = status.project_id
        d = r.deps
        paths = ProjectPaths(pid, d.data_dir)
        artifacts = {kind: d.store.load(ref, pid) for kind, ref in status.refs.items()}
        documents = []
        for doc in d.documents.list(pid):
            item = dict(doc)
            if markdown:
                item["markdown"] = read_text(paths, (doc.get("storage") or {}).get("markdown_path"))
            documents.append(item)
        return {
            "run": status.to_dict(),
            "sources": (artifacts.get("source_registry") or {}).get("sources", []),
            "brand_design": artifacts.get("brand_design"),
            "facts": d.facts.query(pid),
            "documents": documents,
            "assets": d.assets.list(pid),
            "artifacts": artifacts,
        }

    return router


def demo_router() -> APIRouter:
    router = APIRouter()

    @router.get("/demo", include_in_schema=False)
    def demo_page() -> FileResponse:
        return FileResponse(DEMO_PAGE, media_type="text/html")

    return router
