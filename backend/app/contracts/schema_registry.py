"""Validation JSON Schema (draft 2020-12) de tous les schémas de schemas/ et schemas/llm/.

Les `$ref` relatives (« common.schema.json#/$defs/… ») sont résolues via un `referencing.Registry`
indexé par `$id` : aucun accès réseau.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

from app.core.config import get_settings


def _schema_name(path: Path) -> str:
    return path.name.removesuffix(".schema.json")


@lru_cache
def _load() -> tuple[Registry, dict[str, dict[str, Any]]]:
    schemas_dir = get_settings().schemas_dir
    by_name: dict[str, dict[str, Any]] = {}
    resources = []
    paths = sorted(schemas_dir.glob("*.schema.json")) + sorted((schemas_dir / "llm").glob("*.schema.json"))
    for path in paths:
        schema = json.loads(path.read_text(encoding="utf-8"))
        by_name[_schema_name(path)] = schema
        resources.append((schema["$id"], Resource.from_contents(schema)))
    return Registry().with_resources(resources), by_name


def schema_names() -> list[str]:
    return sorted(_load()[1])


def schema_version(name: str) -> str:
    """Valeur imposée de `schema_version` pour un schéma canonique (lue dans le fichier, jamais recopiée)."""
    return _load()[1][name]["properties"]["schema_version"]["const"]


@lru_cache
def _validator(name: str) -> Draft202012Validator:
    registry, by_name = _load()
    if name not in by_name:
        raise KeyError(f"Schéma inconnu : {name!r}")
    return Draft202012Validator(by_name[name], registry=registry, format_checker=FormatChecker())


def validate(name: str, document: Any) -> list[str]:
    """Retourne la liste des erreurs (vide si valide). `name` = nom de fichier sans .schema.json."""
    errors = sorted(_validator(name).iter_errors(document), key=lambda e: list(e.absolute_path))
    return [f"{'/'.join(map(str, e.absolute_path)) or '<racine>'}: {e.message}" for e in errors]
