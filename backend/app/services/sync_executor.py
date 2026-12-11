"""SyncExecutor — exécute un `goodbarber-sync-plan` APPROUVÉ, opération par opération (version P04).

Garanties (CLAUDE.md, limits.goodbarber) :
- idempotence : chaque opération a une ligne `sync_operations` (clé unique) écrite AVANT l'appel ; une
  opération déjà exécutée/vérifiée n'est jamais rejouée (reprise après interruption ou double approbation) ;
- lecture avant écriture : si l'état voulu existe déjà côté GoodBarber, aucune écriture ;
- une ligne restée « executing » (coupure pendant l'appel) est résolue par relecture ; introuvable ⇒ état
  ambigu : opération en échec `ambiguous_remote_state`, jamais réécrite à l'aveugle, et ARRÊT du plan
  (`aborted_ambiguous_state`, limits.goodbarber.abort_on_ambiguous_state) : les opérations suivantes ne
  sont pas tentées ;
- seules les capacités relisibles (`EXECUTABLE_WRITES`) sont exécutées ;
- checklist manuelle mise à jour après exécution (opérations en échec ou non tentées à faire à la main) ;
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

from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.providers.base import ProviderCallContext
from app.providers.goodbarber.gateway import GoodBarberGateway, require_ok
from app.providers.goodbarber.mcp import redact_secrets
from app.services.capability_registry import (
    ADD_SECTION,
    CATEGORY_KINDS,
    CONTENT_ADD,
    CONTENT_KIND,
    EXECUTABLE_WRITES,
    HOME_BLOCK_MARKER,
    HOME_TEXT_MARKER,
    MCP_CHANGE,
    MENU_ITEM_MARKER,
    SEARCH_TAB_MARKER,
    SECTION_DESIGN,
    TARGET_KEY,
)
from app.services.intake import now_iso
from app.services.sync_planner import VALUES_FUNCTION, markers, resolve_markers, same_value
from app.storage.files import ProjectPaths, atomic_write_json
from app.storage.models import SyncOperationRow, utcnow

OnEvent = Callable[[dict[str, Any]], Awaitable[None]]
DONE = ("executed", "verified")


def _plain(text: str) -> str:
    """Texte sans balises ni espaces multiples (comparaison des blocs de page)."""
    return " ".join(re.sub(r"<[^>]+>", " ", text).split()).casefold()


def _value(values: dict[str, Any], key: str) -> Any:
    entry = (values.get("values") or {}).get(key)
    return entry.get("value") if isinstance(entry, dict) else entry


_same = same_value


def update_checklist(plan: dict[str, Any]) -> list[dict[str, Any]]:
    """Checklist après exécution : une tâche manuelle par opération en échec ou non tentée (sans doublon)."""
    checklist = [dict(c) for c in plan.get("manual_checklist") or []]
    known = {(c.get("blueprint_element"), c["task"]) for c in checklist}
    for op in plan["operations"]:
        if op["status"] not in ("failed", "skipped", "approved"):
            continue
        result = op.get("result") or {}
        task = f"À faire à la main : {op['expected_effect']}"[:300]
        if (op["target_element"], task) in known:
            continue
        known.add((op["target_element"], task))
        checklist.append(
            {
                "task": task,
                "reason": f"{op['tool_name']} {op['status']} : {result.get('error_message') or 'non tentée'}"[
                    :500
                ],
                "blueprint_element": op["target_element"],
                "done": False,
                "estimated_minutes": 5,
            }
        )
    return checklist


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
        self._mcp_written: set[str] = set()  # réglages MCP écrits par ce plan (logo réhébergé : relu présent)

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

    # -- réglages par le MCP (myapp_change) : logo, header, accroche, icônes d'onglets (ADR-080) ----

    _ICON_COLLECTIONS = ("v2", "materialicons-round", "materialicons-outlined", "v1")

    async def _mcp_target(
        self, args: dict[str, Any], ctx: ProviderCallContext, *, create: bool
    ) -> dict[str, Any] | None:
        """Arguments myapp_change prêts à envoyer (cible résolue, icônes en icon_id), ou None si la cible
        n'existe pas encore (bloc d'accueil à créer : seulement quand `create`)."""
        where = args.get(TARGET_KEY)
        call = {"target": dict(args["target"]), "changes": [dict(c) for c in args["changes"]]}
        if isinstance(where, dict) and MENU_ITEM_MARKER in where:
            page = str(where[MENU_ITEM_MARKER])
            item = None
            for attempt in range(self.category_poll_attempts):
                pages = (await self.gateway.app_overview(ctx)).get("pages") or []
                found = next((p for p in pages if str(p.get("id")) == page), None)
                if found and found.get("menu_items"):
                    item = str(found["menu_items"][0])
                    break
                if attempt + 1 < self.category_poll_attempts:
                    await asyncio.sleep(self.category_poll_delay_s)
            if item is None:
                raise AppError(
                    ErrorCode.not_found, f"Onglet de la rubrique {page} introuvable", False, "goodbarber"
                )
            call["target"]["item"] = item
        elif isinstance(where, dict) and where.get(SEARCH_TAB_MARKER):
            item = await self._search_tab(ctx)
            if item is None:  # la recherche n'est pas (ou plus) dans la barre d'onglets
                return None
            call["target"]["item"] = item
        elif isinstance(where, dict) and where.get(HOME_TEXT_MARKER):
            wanted = next(c["value"] for c in call["changes"] if c["item"] == "title")
            block = await self._home_text_block(wanted, ctx, create=create)
            if block is None:
                return None
            call["target"]["item"] = block
        for change in call["changes"]:
            if change["intent"] == "icons" and isinstance(change["value"], str):
                change["value"] = await self._icon(call["target"], change["value"], ctx)
            if change["intent"] == "link" and isinstance(change["value"].get("page"), int):
                change["value"] = {"page": str(change["value"]["page"])}
        call["changes"] = [c for c in call["changes"] if c["value"] is not None or c["intent"] != "icons"]
        return call

    async def _search_tab(self, ctx: ProviderCallContext) -> str | None:
        """Onglet de la barre principale qui ouvre la page de recherche du template, s'il y en a un."""
        app = await self.gateway.app_overview(ctx)
        search_pages = {
            str(p["id"]) for p in app.get("pages") or [] if "search" in str(p.get("type")).lower()
        }
        main = ((app.get("menu") or {}).get("zones") or {}).get("main") or []
        return next((str(i["id"]) for i in main if str(i.get("page")) in search_pages), None)

    async def _icon(
        self, target: dict[str, Any], keyword: str, ctx: ProviderCallContext
    ) -> dict[str, str] | None:
        """Mot-clé d'icône → icône réelle de la bibliothèque GoodBarber (nom exact d'abord), sinon None."""
        found = (await self.gateway.mcp_options(target, "icons", ctx, query=keyword)).get("icons") or []

        def rank(icon: dict[str, Any]) -> tuple[bool, int]:
            collection = icon.get("collection")
            order = self._ICON_COLLECTIONS.index(collection) if collection in self._ICON_COLLECTIONS else 9
            return (not _same(icon.get("name"), keyword), order)

        best = min(found, key=rank) if found else None
        return {"icon_id": best["icon_id"]} if best else None

    async def _home_text_block(self, title: str, ctx: ProviderCallContext, *, create: bool) -> str | None:
        """Bloc « about » d'accueil portant l'accroche ; sinon un bloc « about » vierge du template ; sinon
        créé (myapp_add, une seule fois : la relecture suivante le retrouve par son titre)."""
        blocks = [
            b
            for b in (await self.gateway.app_overview(ctx)).get("home_blocks") or []
            if b.get("type") == "about"
        ]
        fresh = None
        for block in blocks:
            texts = await self._mcp_current({"scope": "home_block", "item": str(block["id"])}, "texts", ctx)
            if _same(texts.get("title"), title):
                return str(block["id"])
            if fresh is None and str(texts.get("description") or "").startswith("Lorem"):
                fresh = str(block["id"])
        if fresh or not create:
            return fresh
        self.writes += 1
        await self.gateway.mcp_write("myapp_add", {"add": {"kind": "home_block", "type": "about"}}, ctx)
        blocks = [
            b
            for b in (await self.gateway.app_overview(ctx)).get("home_blocks") or []
            if b.get("type") == "about"
        ]
        return str(max(int(b["id"]) for b in blocks)) if blocks else None

    async def _mcp_current(
        self, target: dict[str, Any], intent: str, ctx: ProviderCallContext
    ) -> dict[str, Any]:
        options = (await self.gateway.mcp_options(target, intent, ctx)).get("options")
        return (
            {
                o["item"]: o.get("current")
                for o in options
                if isinstance(o, dict) and o.get("detail") in (None, "image")
            }
            if isinstance(options, list)
            else {}
        )

    async def _find_mcp(
        self, op: dict[str, Any], args: dict[str, Any], ctx: ProviderCallContext
    ) -> str | None:
        call = await self._mcp_target(args, ctx, create=False)
        if call is None:
            where = args.get(TARGET_KEY)
            searched = isinstance(where, dict) and where.get(SEARCH_TAB_MARKER)
            return "state_matches" if searched else None
        if any(c["intent"] == "order" for c in call["changes"]):  # onglet recherche encore dans la barre
            return None
        for intent in {c["intent"] for c in call["changes"]}:
            current = await self._mcp_current(call["target"], intent, ctx)
            for change in (c for c in call["changes"] if c["intent"] == intent):
                now = current.get(change["item"])
                if intent == "logo":  # image réhébergée : présente, et écrite par ce plan
                    ok = now is not None and op["op_id"] in self._mcp_written
                elif intent == "icons":
                    ok = isinstance(now, dict) and now.get("icon_id") == change["value"]["icon_id"]
                elif intent == "link":
                    ok = now is not None
                elif change["value"] is None or isinstance(
                    change["value"], bool
                ):  # image retirée, visibilité
                    ok = (now or None) == change["value"] or (change["value"] is False and now is False)
                else:
                    ok = _same(now, change["value"])
                if not ok:
                    return None
        return "state_matches"

    async def _write_mcp(
        self, op: dict[str, Any], args: dict[str, Any], ctx: ProviderCallContext
    ) -> dict[str, Any]:
        call = await self._mcp_target(args, ctx, create=True)
        if call is None or not call["changes"]:
            raise AppError(
                ErrorCode.not_found, f"Cible MCP introuvable : {op['target_element']}", False, "goodbarber"
            )
        response = await self.gateway.mcp_write("myapp_change", call, ctx)
        if call["target"]["scope"] == "home_block":  # l'accroche en tête de l'accueil (testé en réel)
            self.writes += 1
            await self.gateway.mcp_write(
                "myapp_change",
                {"target": call["target"], "changes": [{"intent": "order", "value": {"position": 1}}]},
                ctx,
            )
        self._mcp_written.add(op["op_id"])
        return response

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
            return await self._find_content(args, ctx)
        if cap == MCP_CHANGE:
            return await self._find_mcp(op, args, ctx)
        section_id = args.get(TARGET_KEY)
        function_id = SECTION_DESIGN.get(cap) or VALUES_FUNCTION.get(cap)
        if function_id is None:
            raise AppError(ErrorCode.internal, f"Capacité sans relecture connue : {cap}", False)
        if cap in SECTION_DESIGN and not isinstance(section_id, int):
            raise AppError(ErrorCode.not_found, f"Rubrique cible inconnue pour {function_id}", False)
        values = await self.gateway.get_values(function_id, ctx, section_id=section_id)
        keys = [k for k in args if k not in ("palette.name", "palette.apply", TARGET_KEY)]
        if keys and all(_same(_value(values, k), args[k]) for k in keys):
            return "state_matches"
        return None

    async def _find_content(self, args: dict[str, Any], ctx: ProviderCallContext) -> str | None:
        kind = args.get("type", "article")
        if kind == "photo":  # galerie : toutes les photos du plan déjà présentes (par titre)
            titles = [p.get("title") for p in args["photos"]]
            items = await self.gateway.list_content("photo", ctx, section_id=args["section_id"])
            present = [i for i in items if any(_same(i.get("title"), t) for t in titles)]
            return str(present[0]["id"]) if titles and len(present) >= len(titles) else None
        if kind == "page":  # page À propos : le texte du plan est déjà dans un bloc
            wanted = [_plain(b["text"]) for b in args.get("blocks", []) if b.get("kind") == "text"]
            blocks = await self.gateway.page_blocks(args["content_id"], ctx)
            texts = [_plain(b.get("content") or "") for b in blocks]
            if wanted and all(any(w[:120] and w[:120] in t for t in texts) for w in wanted):
                return str(args["content_id"])
            return None
        for item in await self.gateway.list_content(kind, ctx, category_id=args["category_ids"][0]):
            if _same(item.get("title"), args["title"]):
                return str(item["id"])
        return None

    # Une rubrique tout juste créée met quelques secondes à apparaître dans content_get (MCP) :
    # relectures espacées (lecture seule, sans risque) avant de conclure à l'absence de catégorie. Mesuré en
    # réel (P09) : > 20 s possible. Catégorie toujours absente ⇒ articles de CETTE rubrique non écrits
    # (`not_found`, à relancer : la reprise est idempotente) ; ce n'est pas un état ambigu (rien n'a été
    # écrit à l'aveugle), le reste du plan continue.
    category_poll_attempts = 10
    category_poll_delay_s = 3.0

    async def _category_of(
        self, section_id: str, ctx: ProviderCallContext, kind: str = "article"
    ) -> int | None:
        for attempt in range(self.category_poll_attempts):
            for section in await self.gateway.content_sections(kind, ctx):
                if str(section.get("id")) == str(section_id):
                    categories = [c for c in section.get("categories") or [] if c.get("id")]
                    if categories:
                        return int(categories[0]["id"])
            if attempt + 1 < self.category_poll_attempts:
                await asyncio.sleep(self.category_poll_delay_s)
        return None

    async def _home_block(self, args: dict[str, Any], ctx: ProviderCallContext) -> dict[str, Any]:
        """Cible {"$home_block_of": id de rubrique} → id du bloc d'accueil de cette rubrique (créé par
        add_section ; relectures espacées comme pour les catégories)."""
        where = args.get(TARGET_KEY)
        if not (isinstance(where, dict) and set(where) == {HOME_BLOCK_MARKER}):
            return args
        for attempt in range(self.category_poll_attempts):
            block = await self.gateway.home_block_of(int(where[HOME_BLOCK_MARKER]), ctx)
            if block is not None:
                return {**args, TARGET_KEY: block}
            if attempt + 1 < self.category_poll_attempts:
                await asyncio.sleep(self.category_poll_delay_s)
        raise AppError(
            ErrorCode.not_found,
            f"Bloc d'accueil de la rubrique {where[HOME_BLOCK_MARKER]} introuvable : réglage non écrit",
            False,
            "goodbarber",
        )

    async def _write(
        self, op: dict[str, Any], args: dict[str, Any], ctx: ProviderCallContext
    ) -> dict[str, Any]:
        self.writes += 1
        cap = op["capability_ref"]
        if cap == CONTENT_ADD:
            return await self.gateway.mcp_write(op["tool_name"], args, ctx)
        if cap == MCP_CHANGE:
            return await self._write_mcp(op, args, ctx)
        options = {k: v for k, v in args.items() if k != TARGET_KEY}
        return require_ok(
            await self.gateway.call_function(
                op["tool_name"], options, op["idempotency_key"], ctx, section_id=args.get(TARGET_KEY)
            ),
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
        unseen: set[str] = set()  # rubriques créées dont la catégorie reste invisible (délai MCP)
        # type de contenu de chaque rubrique créée par le plan (catégorie à relire : article, event, map)
        kinds = {
            o["op_id"]: CONTENT_KIND.get(o["arguments"].get("type"))
            for o in plan["operations"]
            if o["capability_ref"] == ADD_SECTION
        }
        out_dir = self.paths.structured / "sync"
        abort = get_settings().config["limits"]["goodbarber"]["abort_on_ambiguous_state"]
        aborted = False
        for op in sorted(plan["operations"], key=lambda o: o["order"]):
            if aborted:  # état distant ambigu : plus aucune écriture dans ce plan
                op["status"] = "skipped"
                op["result"] = {
                    **(op.get("result") or {}),
                    "error_code": ErrorCode.ambiguous_remote_state.value,
                    "error_message": "non tentée : arrêt sur état distant ambigu",
                }
                continue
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
                if op["capability_ref"] not in EXECUTABLE_WRITES:
                    raise AppError(
                        ErrorCode.policy_denied,
                        f"Capacité non exécutable (relecture inconnue) : {op['capability_ref']}",
                        False,
                    )
                for dep in markers(op["arguments"]):  # catégorie pas encore visible au tour précédent
                    section_id = remote_ids.get(dep)
                    if dep not in categories and section_id:
                        category = (
                            None
                            if dep in unseen
                            else await self._category_of(section_id, ctx, kinds.get(dep) or "article")
                        )
                        if category is None:
                            unseen.add(dep)  # pas de nouvelle attente pour les articles suivants
                            raise AppError(
                                ErrorCode.not_found,
                                f"Catégorie de la rubrique {section_id} pas encore visible côté GoodBarber "
                                "(délai MCP) : article non écrit, relancer la synchronisation",
                                False,
                                "goodbarber",
                            )
                        categories[dep] = category
                args = resolve_markers(
                    op["arguments"], categories, {k: int(v) for k, v in remote_ids.items()}
                )
                args = await self._home_block(args, ctx)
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
                    kind = kinds.get(op["op_id"])
                    has_contents = any(op["op_id"] in markers(o["arguments"]) for o in plan["operations"])
                    if kind in CATEGORY_KINDS and has_contents:
                        category_id = await self._category_of(remote_id, ctx, kind)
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
                aborted = abort and exc.code == ErrorCode.ambiguous_remote_state
            await on_event(
                {
                    "op_id": op["op_id"],
                    "tool": op["tool_name"],
                    "status": op["status"],
                    "target": op["target_element"],
                }
            )
        statuses = [o["status"] for o in plan["operations"]]
        plan["manual_checklist"] = update_checklist(plan)
        if aborted:
            plan["status"] = "aborted_ambiguous_state"
        elif all(s in ("verified", "executed") for s in statuses):
            plan["status"] = "verified"
        elif any(s in ("verified", "executed") for s in statuses):
            plan["status"] = "partially_synced"
        else:
            plan["status"] = "failed"
        return plan
