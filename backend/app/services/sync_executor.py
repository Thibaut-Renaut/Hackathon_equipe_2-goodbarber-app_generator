"""SyncExecutor — exécute un `goodbarber-sync-plan` APPROUVÉ, opération par opération (version P04).

Garanties (CLAUDE.md, limits.goodbarber) :
- idempotence : chaque opération a une ligne `sync_operations` (clé unique) écrite AVANT l'appel ; une
  opération déjà exécutée/vérifiée n'est jamais rejouée (reprise après interruption ou double approbation) ;
- lecture avant écriture : si l'état voulu existe déjà côté GoodBarber, aucune écriture ;
- une ligne restée « executing » (coupure pendant l'appel) est résolue par relecture ; introuvable ⇒ état
  ambigu, opération en échec `ambiguous_remote_state` (abort_on_ambiguous_state), jamais réécrite à
  l'aveugle ;
- MCP sans clé d'idempotence : aucune nouvelle tentative automatique ;
- vérification après écriture par relecture ; réponses stockées sans secret (redact_secrets).
"""

from __future__ import annotations

import asyncio
import re
from collections.abc import Awaitable, Callable
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.errors import AppError, ErrorCode
from app.providers.base import ProviderCallContext
from app.providers.goodbarber.gateway import GoodBarberGateway, require_ok
from app.providers.goodbarber.mcp import redact_secrets
from app.services.capability_registry import (
    ADD_SECTION,
    CONTENT_ADD,
    CREATE_PALETTE,
    UPDATE_DESIGN,
    UPDATE_NAME,
)
from app.services.intake import now_iso
from app.services.sync_planner import resolve_markers
from app.storage.files import ProjectPaths, atomic_write_json
from app.storage.models import SyncOperationRow, utcnow

OnEvent = Callable[[dict[str, Any]], Awaitable[None]]
DONE = ("executed", "verified")


def _value(values: dict[str, Any], key: str) -> Any:
    entry = (values.get("values") or {}).get(key)
    return entry.get("value") if isinstance(entry, dict) else entry


def _same(a: Any, b: Any) -> bool:
    if isinstance(a, str) and isinstance(b, str):
        return a.strip().casefold() == b.strip().casefold()
    return a == b


class SyncExecutor:
    def __init__(
        self,
        *,
        gateway: GoodBarberGateway,
        sessions: sessionmaker[Session],
        paths: ProjectPaths,
        project_id: str,
    ) -> None:
        self.gateway = gateway
        self.sessions = sessions
        self.paths = paths
        self.project_id = project_id
        self.writes = 0  # écritures réellement envoyées (tests de non-duplication)

    # -- journal local des opérations ------------------------------------------------------------------

    def _row(self, key: str) -> dict[str, Any] | None:
        with self.sessions() as session:
            row = session.scalar(select(SyncOperationRow).where(SyncOperationRow.idempotency_key == key))
            return None if row is None else {"status": row.status, **row.data}

    def _save(self, op: dict[str, Any], status: str, **extra: Any) -> None:
        data = {
            "op_id": op["op_id"],
            "tool_name": op["tool_name"],
            "target_element": op["target_element"],
            **extra,
        }
        with self.sessions.begin() as session:
            row = session.scalar(
                select(SyncOperationRow).where(SyncOperationRow.idempotency_key == op["idempotency_key"])
            )
            if row is None:
                session.add(
                    SyncOperationRow(
                        operation_id=op["op_id"],
                        project_id=self.project_id,
                        idempotency_key=op["idempotency_key"],
                        status=status,
                        data=data,
                    )
                )
            else:
                row.status, row.data, row.updated_at = status, {**row.data, **data}, utcnow()

    # -- lecture de l'état distant -------------------------------------------------------------------

    async def _find(self, op: dict[str, Any], args: dict[str, Any], ctx: ProviderCallContext) -> str | None:
        """Identifiant (ou marqueur) de l'état voulu s'il existe déjà côté GoodBarber, sinon None."""
        cap = op["capability_ref"]
        if cap == ADD_SECTION:
            for section in await self.gateway.list_sections(ctx):
                if _same(section.get("name"), args["title"]) and section.get("section_type") == args["type"]:
                    return str(section["id"])
            return None
        if cap == CONTENT_ADD:
            for item in await self.gateway.list_articles(args["category_ids"][0], ctx):
                if _same(item.get("title"), args["title"]):
                    return str(item["id"])
            return None
        function_id = {
            CREATE_PALETTE: "colors.apply_palette",
            UPDATE_NAME: "preview_icon.update_name",
            UPDATE_DESIGN: "general.update_design",
        }.get(cap)
        if function_id is None:
            raise AppError(ErrorCode.internal, f"Capacité sans relecture connue : {cap}", False)
        values = await self.gateway.get_values(function_id, ctx)
        keys = [k for k in args if k not in ("palette.name", "palette.apply")]
        if keys and all(_same(_value(values, k), args[k]) for k in keys):
            return "state_matches"
        return None

    # Une rubrique tout juste créée met quelques secondes à apparaître dans content_get (MCP) :
    # relectures espacées (lecture seule, sans risque) avant de conclure à l'absence de catégorie.
    category_poll_attempts = 6
    category_poll_delay_s = 2.0

    async def _category_of(self, section_id: str, ctx: ProviderCallContext) -> int | None:
        for attempt in range(self.category_poll_attempts):
            for section in await self.gateway.article_sections(ctx):
                if str(section.get("id")) == str(section_id):
                    categories = section.get("categories") or []
                    if categories:
                        return int(categories[0]["id"])
            if attempt + 1 < self.category_poll_attempts:
                await asyncio.sleep(self.category_poll_delay_s)
        return None

    async def _write(
        self, op: dict[str, Any], args: dict[str, Any], ctx: ProviderCallContext
    ) -> dict[str, Any]:
        self.writes += 1
        cap = op["capability_ref"]
        if cap == CONTENT_ADD:
            return await self.gateway.mcp_write(op["tool_name"], args, ctx)
        return require_ok(
            await self.gateway.call_function(op["tool_name"], args, op["idempotency_key"], ctx),
            op["tool_name"],
        )

    # -- exécution --------------------------------------------------------------------------------------

    async def execute(
        self, plan: dict[str, Any], ctx: ProviderCallContext, on_event: OnEvent
    ) -> dict[str, Any]:
        if plan["status"] not in ("approved", "executing", "partially_synced", "verified") or not plan.get(
            "approval"
        ):
            raise AppError(
                ErrorCode.policy_denied, "Plan de synchronisation non approuvé : aucune écriture", False
            )
        plan = {
            **plan,
            "status": "executing",
            "operations": [dict(o) for o in plan["operations"]],
            "remote_id_map": dict(plan.get("remote_id_map") or {}),
        }
        categories: dict[str, int] = {}
        remote_ids: dict[str, str] = {}  # op_id d'une rubrique → id distant
        failed: set[str] = set()
        out_dir = self.paths.structured / "sync"
        for op in sorted(plan["operations"], key=lambda o: o["order"]):
            result = dict(op.get("result") or {})
            previous = self._row(op["idempotency_key"])
            if previous and previous["status"] in DONE:
                if previous.get("category_id"):
                    categories[op["op_id"]] = previous["category_id"]
                    categories[previous["op_id"]] = previous["category_id"]
                op["status"] = previous["status"]
                op["result"] = {
                    **result,
                    "remote_id": previous.get("remote_id"),
                    "verification_note": "déjà exécutée (reprise) : non rejouée",
                }
                if previous.get("remote_id") and op["capability_ref"] == ADD_SECTION:
                    plan["remote_id_map"][op["target_element"]] = previous["remote_id"]
                    remote_ids[op["op_id"]] = previous["remote_id"]
                continue
            if any(dep in failed for dep in op.get("depends_on", [])):
                op["status"] = "skipped"
                op["result"] = {
                    **result,
                    "error_code": "not_found",
                    "error_message": "dépendance en échec : opération non tentée",
                }
                failed.add(op["op_id"])
                continue
            try:
                for dep in op.get("depends_on", []):  # catégorie pas encore visible au tour précédent
                    section_id = remote_ids.get(dep)
                    if dep not in categories and section_id:
                        category = await self._category_of(section_id, ctx)
                        if category is not None:
                            categories[dep] = category
                args = resolve_markers(op["arguments"], categories)
                remote_id = await self._find(op, args, ctx)
                if previous and previous["status"] == "executing" and remote_id is None:
                    raise AppError(
                        ErrorCode.ambiguous_remote_state,
                        "Coupure pendant l'écriture et état distant introuvable : opération non rejouée",
                        False,
                        "goodbarber",
                    )
                note = "état voulu déjà présent : aucune écriture" if remote_id else None
                if remote_id is None:
                    self._save(op, "executing", started_at=now_iso())
                    response = await self._write(op, args, ctx)
                    path = out_dir / f"{op['op_id']}.json"
                    atomic_write_json(path, redact_secrets(response))
                    result["response_path"] = self.paths.relative(path)
                    result["executed_at"] = now_iso()
                    created = (response.get("created") or {}).get("id")
                    remote_id = await self._find(op, args, ctx)
                    if remote_id is None:
                        raise AppError(
                            ErrorCode.ambiguous_remote_state,
                            "Écriture acceptée mais état introuvable à la relecture",
                            False,
                            "goodbarber",
                        )
                    remote_id = str(created or remote_id)
                    note = "écrit puis relu"
                category_id = None
                if op["capability_ref"] == ADD_SECTION and remote_id and re.match(r"^\d+$", remote_id):
                    plan["remote_id_map"][op["target_element"]] = remote_id
                    remote_ids[op["op_id"]] = remote_id
                    category_id = await self._category_of(remote_id, ctx)
                    if category_id is not None:
                        categories[op["op_id"]] = category_id
                result.update(
                    {
                        "remote_id": None if remote_id == "state_matches" else remote_id,
                        "verified_at": now_iso(),
                        "verification_note": note,
                        "error_code": None,
                        "error_message": None,
                    }
                )
                op["status"] = "verified"
                op["result"] = result
                self._save(op, "verified", remote_id=result["remote_id"], category_id=category_id)
            except AppError as exc:
                failed.add(op["op_id"])
                op["status"] = "failed"
                op["result"] = {**result, "error_code": exc.code.value, "error_message": exc.message[:300]}
                self._save(op, "failed", error_code=exc.code.value)
            await on_event(
                {
                    "op_id": op["op_id"],
                    "tool": op["tool_name"],
                    "status": op["status"],
                    "target": op["target_element"],
                }
            )
        statuses = [o["status"] for o in plan["operations"]]
        if all(s in ("verified", "executed") for s in statuses):
            plan["status"] = "verified"
        elif any(s in ("verified", "executed") for s in statuses):
            plan["status"] = "partially_synced"
        else:
            plan["status"] = "failed"
        return plan
