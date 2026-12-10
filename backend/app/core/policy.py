"""PolicyGuard : applique config/tool_policies.json avant chaque appel externe.

- outil absent de `allowed_tools` du nœud -> refus ;
- domaine : "*" = tout domaine public, "registry" = domaines du Source Registry (ctx.registry_domains),
  liste vide = aucune URL autorisée ;
- `max_calls` par (run, nœud).
Tout refus lève AppError(policy_denied) et est journalisé (warning).
"""

from __future__ import annotations

import logging
from collections import Counter
from typing import Any
from urllib.parse import urlsplit

from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.providers.base import ProviderCallContext

log = logging.getLogger(__name__)


def _domain_matches(host: str, domain: str) -> bool:
    host, domain = host.lower().removeprefix("www."), domain.lower().removeprefix("www.")
    return host == domain or host.endswith("." + domain)


class PolicyGuard:
    def __init__(self, policies: dict[str, Any] | None = None) -> None:
        data = policies if policies is not None else get_settings().config["tool_policies"]
        self._policies = {p["node_id"]: p for p in data["policies"]}
        self._calls: Counter[tuple[str, str]] = Counter()

    def _deny(self, ctx: ProviderCallContext, tool: str, reason: str) -> AppError:
        log.warning(
            "Appel refusé par la policy",
            extra={"run_id": ctx.run_id, "node_id": ctx.node_id, "tool": tool, "reason": reason},
        )
        return AppError(ErrorCode.policy_denied, f"{ctx.node_id} / {tool} : {reason}")

    def authorize(self, ctx: ProviderCallContext, tool: str, url: str | None = None) -> None:
        policy = self._policies.get(ctx.node_id)
        if policy is None:
            raise self._deny(ctx, tool, "aucune policy pour ce nœud")
        if tool not in policy["allowed_tools"]:
            raise self._deny(ctx, tool, "outil non autorisé")
        if url is not None:
            host = urlsplit(url).hostname or ""
            domains = policy.get("allowed_domains", [])
            if "*" in domains:
                pass
            elif "registry" in domains:
                if not any(_domain_matches(host, d) for d in ctx.registry_domains):
                    raise self._deny(ctx, tool, f"domaine hors Source Registry : {host}")
            elif not any(_domain_matches(host, d) for d in domains):
                raise self._deny(ctx, tool, f"domaine non autorisé : {host}")
        key = (ctx.run_id, ctx.node_id)
        if self._calls[key] >= policy["max_calls"]:
            raise self._deny(ctx, tool, f"max_calls atteint ({policy['max_calls']})")
        self._calls[key] += 1

    def policy(self, node_id: str) -> dict[str, Any] | None:
        return self._policies.get(node_id)

    def calls(self, run_id: str, node_id: str) -> int:
        return self._calls[(run_id, node_id)]
