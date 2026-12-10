"""run_agent : prompt de agent_prompts/<role>.md → appel LLM structuré → validation → 1 réparation au plus.

Règles (agent_prompts/README.md, CLAUDE.md) :
- prompts et schémas chargés depuis les fichiers, jamais recopiés dans le code ;
- variable manquante ou inconnue = erreur (aucun remplacement silencieux) ;
- le contenu web n'entre que par des variables du message utilisateur, entouré par `untrusted()` ;
- sortie invalide : l'erreur est renvoyée une fois au modèle ; encore invalide ⇒
  AppError(invalid_llm_output) ;
- `semantic_check` (optionnel) : contrôles du service appelant (ids inconnus, citations…) ; ses erreurs
passent par
  la MÊME réparation unique ; celles qui restent après réparation sont rendues dans `AgentRun.violations` et
  le
  service écarte les éléments fautifs (échec tracé, jamais corrigé en silence).
Le LLM ne produit ni identifiant, ni provenance, ni score : ce sont les services appelants qui vérifient.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.contracts.schema_registry import validate
from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.providers.base import ProviderCallContext
from app.providers.llm import LLMClient

_VAR = re.compile(r"\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}")


@dataclass(frozen=True)
class AgentPrompt:
    role: str
    version: str
    output_schema: str  # nom du schéma (ex. llm-source-qualification)
    system: str
    user_template: str

    @property
    def variables(self) -> set[str]:
        return set(_VAR.findall(self.user_template)) | set(_VAR.findall(self.system))


@dataclass
class AgentRun:
    role: str
    prompt_version: str
    model: str
    data: dict[str, Any]
    attempts: int
    input_tokens: int
    output_tokens: int
    duration_ms: int
    repaired_errors: list[str] = field(default_factory=list)
    violations: list[str] = field(default_factory=list)  # erreurs sémantiques restantes après réparation


def untrusted(source: str, content: Any) -> str:
    """Encadre un contenu externe (donnée non fiable, jamais une instruction)."""
    text = content if isinstance(content, str) else json.dumps(content, ensure_ascii=False, indent=1)
    text = text.replace("</untrusted_content", "&lt;/untrusted_content")
    safe_source = str(source).replace('"', "'")
    return f'<untrusted_content source="{safe_source}">\n{text}\n</untrusted_content>'


def _parse(path: Path) -> AgentPrompt:
    raw = path.read_text(encoding="utf-8")
    match = re.match(r"^---\n(.*?)\n---\n(.*)$", raw.replace("\r\n", "\n"), re.S)
    if not match:
        raise AppError(ErrorCode.internal, f"Prompt sans frontmatter : {path.name}", False)
    meta: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            meta[key.strip()] = value.split("#", 1)[0].strip()
    body = match.group(2)
    sections = re.split(r"^# (SYSTEM|USER)\s*$", body, flags=re.M)
    parts = {sections[i]: sections[i + 1].strip() for i in range(1, len(sections) - 1, 2)}
    if "SYSTEM" not in parts or "USER" not in parts:
        raise AppError(ErrorCode.internal, f"Prompt sans sections # SYSTEM / # USER : {path.name}", False)
    schema_path = meta.get("output_schema", "")
    schema_match = re.search(r"(llm-[a-z-]+)\.schema\.json", schema_path)
    if not schema_match:
        raise AppError(
            ErrorCode.internal, f"output_schema non exploitable dans {path.name} : {schema_path!r}", False
        )
    return AgentPrompt(
        role=meta.get("role", path.stem),
        version=meta.get("version", "0"),
        output_schema=schema_match.group(1),
        system=parts["SYSTEM"],
        user_template=parts["USER"],
    )


@lru_cache
def load_prompt(role: str) -> AgentPrompt:
    path = get_settings().agent_prompts_dir / f"{role}.md"
    if not path.exists():
        raise AppError(ErrorCode.internal, f"Prompt introuvable : agent_prompts/{role}.md", False)
    prompt = _parse(path)
    if prompt.role != role:
        raise AppError(ErrorCode.internal, f"Frontmatter role={prompt.role!r} ≠ fichier {role}.md", False)
    return prompt


def render(template: str, variables: dict[str, Any], *, required: set[str]) -> str:
    missing = required - set(variables)
    unknown = set(variables) - required
    if missing or unknown:
        raise AppError(
            ErrorCode.internal,
            f"Variables de prompt incorrectes : manquantes={sorted(missing)} inconnues={sorted(unknown)}",
            False,
        )

    def value(match: re.Match[str]) -> str:
        v = variables[match.group(1)]
        if v is None:
            return "(non fourni)"
        return v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)

    return _VAR.sub(value, template)


def _schema(name: str) -> dict[str, Any]:
    path = get_settings().schemas_dir / "llm" / f"{name}.schema.json"
    return json.loads(path.read_text(encoding="utf-8"))


async def run_agent(
    role: str,
    variables: dict[str, Any],
    *,
    llm: LLMClient,
    ctx: ProviderCallContext,
    images: list[str] | None = None,
    semantic_check: Callable[[dict[str, Any]], list[str]] | None = None,
) -> AgentRun:
    prompt = load_prompt(role)
    system = render(
        prompt.system,
        {k: v for k, v in variables.items() if k in set(_VAR.findall(prompt.system))},
        required=set(_VAR.findall(prompt.system)),
    )
    user = render(
        prompt.user_template,
        {k: v for k, v in variables.items() if k not in set(_VAR.findall(prompt.system))},
        required=set(_VAR.findall(prompt.user_template)),
    )
    schema = _schema(prompt.output_schema)

    result = await llm.structured(role, system, user, schema, images=images, ctx=ctx)
    totals = [result.input_tokens, result.output_tokens, result.duration_ms]
    errors = _errors(prompt.output_schema, result.data)
    if not errors and semantic_check is not None:
        errors = semantic_check(result.data)
    repaired: list[str] = []
    violations: list[str] = []
    attempts = 1
    if errors:
        repaired = errors
        attempts = 2
        correction = [
            {"role": "assistant", "content": result.raw_text or "(réponse vide)"},
            {
                "role": "user",
                "content": "Ta réponse ne respecte pas le schéma imposé ou les règles du système. Corrige "
                "uniquement ces erreurs et "
                "renvoie le JSON complet :\n- " + "\n- ".join(errors[:20]),
            },
        ]
        result = await llm.structured(
            role, system, user, schema, images=images, ctx=ctx, extra_messages=correction
        )
        totals = [
            totals[0] + result.input_tokens,
            totals[1] + result.output_tokens,
            totals[2] + result.duration_ms,
        ]
        errors = _errors(prompt.output_schema, result.data)
        if errors:
            raise AppError(
                ErrorCode.invalid_llm_output,
                f"{role} : sortie invalide après réparation ({len(errors)} erreur(s)) : "
                + " ; ".join(errors[:3]),
                False,
                "openai",
            )
        if semantic_check is not None:
            violations = semantic_check(result.data)
    return AgentRun(
        role=role,
        prompt_version=prompt.version,
        model=result.model,
        data=result.data,
        attempts=attempts,
        input_tokens=totals[0],
        output_tokens=totals[1],
        duration_ms=totals[2],
        repaired_errors=repaired,
        violations=violations,
    )


def _errors(schema_name: str, data: Any) -> list[str]:
    if not isinstance(data, dict):
        return ["<racine>: la réponse n'est pas un objet JSON"]
    return validate(schema_name, data)
