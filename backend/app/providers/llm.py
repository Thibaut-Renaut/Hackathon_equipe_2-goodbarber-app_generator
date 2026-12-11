"""Client LLM (OpenAI Chat Completions, httpx direct) : sortie structurée par JSON Schema.

- modèle, effort de raisonnement et plafond de sortie : config/models.json[role] (jamais codés en dur) ;
- `response_format: json_schema` (strict selon config/providers.json openai.strict_schema) ; la sortie est
  de toute façon revalidée par run_agent ;
- images (vision) envoyées en data URI ; le contenu web n'est jamais mis dans le message système (run_agent) ;
- policy (outil `llm_structured`, max_input_tokens_per_call), budget et coût (CostRecorder.record_llm) ;
- trace LangSmith par appel si LANGSMITH_TRACING est actif (sans clé ni image dans la trace).
"""

from __future__ import annotations

import base64
import json
import mimetypes
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

import httpx

from app.core.config import Settings, get_settings
from app.core.errors import AppError, ErrorCode
from app.core.http import request_json, require_key
from app.core.policy import PolicyGuard
from app.core.tracing import traced
from app.providers.base import ProviderCallContext

PROVIDER = "openai"
TOOL = "llm_structured"


@dataclass
class LLMResult:
    data: dict[str, Any]
    model: str
    input_tokens: int
    output_tokens: int
    duration_ms: int
    raw_text: str


class LLMClient(Protocol):
    async def structured(
        self,
        role: str,
        system: str,
        user: str,
        json_schema: dict[str, Any],
        *,
        images: list[str] | None = None,
        ctx: ProviderCallContext,
        extra_messages: list[dict[str, Any]] | None = None,
    ) -> LLMResult: ...


def _openai_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """Retire les clés de méta-schéma que l'API n'attend pas ; le reste est envoyé tel quel."""
    return {k: v for k, v in schema.items() if k not in ("$schema", "$id", "title", "description")}


def _image_part(path_or_url: str) -> dict[str, Any]:
    if path_or_url.startswith(("https://", "data:")):
        url = path_or_url
    else:
        path = Path(path_or_url)
        mime = mimetypes.guess_type(path.name)[0] or "image/png"
        url = f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode()}"
    return {"type": "image_url", "image_url": {"url": url}}


class OpenAIClient:
    def __init__(
        self,
        *,
        client: httpx.AsyncClient | None = None,
        guard: PolicyGuard | None = None,
        settings: Settings | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.cfg: dict[str, Any] = self.settings.config["providers"]["openai"]
        self.models: dict[str, Any] = self.settings.config["models"]
        self.client = client or httpx.AsyncClient()
        self.guard = guard or PolicyGuard()

    def role_config(self, role: str) -> dict[str, Any]:
        roles = self.models.get("roles", {})
        if role not in roles:
            raise AppError(ErrorCode.internal, f"Rôle LLM absent de config/models.json : {role!r}", False)
        cfg = roles[role]
        if not cfg.get("model") or str(cfg["model"]).startswith("TO_FILL"):
            raise AppError(
                ErrorCode.internal, f"Modèle non renseigné pour {role} (config/models.json)", False
            )
        return cfg

    def _check_input_size(self, ctx: ProviderCallContext, text: str) -> None:
        policy = self.guard.policy(ctx.node_id)
        limit = policy.get("max_input_tokens_per_call") if policy else None
        estimate = len(text) // 3  # estimation prudente (≈ 3 caractères par token en français)
        if limit and estimate > limit:
            raise AppError(
                ErrorCode.budget_exceeded,
                f"Entrée trop longue pour {ctx.node_id} : ~{estimate} tokens > {limit} (tool_policies.json)",
                False,
                PROVIDER,
            )

    async def structured(
        self,
        role: str,
        system: str,
        user: str,
        json_schema: dict[str, Any],
        *,
        images: list[str] | None = None,
        ctx: ProviderCallContext,
        extra_messages: list[dict[str, Any]] | None = None,
    ) -> LLMResult:
        cfg = self.role_config(role)
        model = cfg["model"]
        self.guard.authorize(ctx, TOOL)
        ctx.cost.check_budget(ctx.run_id)
        self._check_input_size(ctx, system + user + json.dumps(extra_messages or []))
        user_content: Any = user
        if images:
            user_content = [{"type": "text", "text": user}, *[_image_part(i) for i in images]]
        body: dict[str, Any] = {
            "model": model,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user_content},
                *(extra_messages or []),
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": role,
                    "schema": _openai_schema(json_schema),
                    "strict": bool(self.cfg.get("strict_schema", True)),
                },
            },
        }
        if cfg.get("reasoning_effort"):
            body["reasoning_effort"] = cfg["reasoning_effort"]
        if cfg.get("temperature") is not None:
            body["temperature"] = cfg["temperature"]
        if cfg.get("max_output_tokens"):
            body["max_completion_tokens"] = cfg["max_output_tokens"]

        key = require_key(self.settings.openai_api_key, PROVIDER, "OPENAI_API_KEY")
        started = time.monotonic()

        async def call() -> dict[str, Any]:
            return await request_json(
                self.client,
                "POST",
                f"{self.cfg['base_url']}/chat/completions",
                provider=PROVIDER,
                timeout=cfg.get("timeout_seconds") or self.cfg["timeout_seconds"],  # délai par rôle
                headers={"Authorization": f"Bearer {key}"},
                json=body,
                max_retries=self.cfg["max_retries"],
            )

        response = await traced(
            name=f"llm:{role}",
            run_type="llm",
            inputs={
                "role": role,
                "model": model,
                "system": system,
                "user": user,
                "images": len(images or []),
            },
            metadata={
                "run_id": ctx.run_id,
                "node": ctx.node_id,
                "ls_provider": "openai",
                "ls_model_name": model,
            },
            fn=call,
        )
        duration_ms = int((time.monotonic() - started) * 1000)
        usage = response.get("usage") or {}
        input_tokens, output_tokens = (
            int(usage.get("prompt_tokens", 0)),
            int(usage.get("completion_tokens", 0)),
        )
        ctx.cost.record_llm(ctx.run_id, ctx.node_id, model, input_tokens, output_tokens, duration_ms)
        ctx.cost.check_budget(ctx.run_id)

        choice = (response.get("choices") or [{}])[0]
        message = choice.get("message") or {}
        if message.get("refusal"):
            raise AppError(
                ErrorCode.invalid_llm_output,
                f"{role} : refus du modèle ({message['refusal'][:200]})",
                False,
                PROVIDER,
            )
        text = message.get("content") or ""
        if choice.get("finish_reason") == "length":
            raise AppError(
                ErrorCode.invalid_llm_output, f"{role} : sortie tronquée (max_output_tokens)", False, PROVIDER
            )
        try:
            data = json.loads(text)
        except ValueError:
            data = None
        return LLMResult(
            data=data,
            model=model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            duration_ms=duration_ms,
            raw_text=text,
        )
