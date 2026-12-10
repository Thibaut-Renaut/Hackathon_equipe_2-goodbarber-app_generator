"""Accès aux modèles Pydantic générés par nom de schéma (ex. model_for("knowledge-fact"))."""

from __future__ import annotations

from importlib import import_module

from pydantic import BaseModel

from app.contracts.generated.index import ROOT_MODELS
from app.contracts.generated.llm.index import ROOT_MODELS as LLM_ROOT_MODELS


def model_for(schema_name: str) -> type[BaseModel]:
    if schema_name in ROOT_MODELS:
        package, target = "app.contracts.generated", ROOT_MODELS[schema_name]
    elif schema_name in LLM_ROOT_MODELS:
        package, target = "app.contracts.generated.llm", LLM_ROOT_MODELS[schema_name]
    else:
        raise KeyError(f"Aucun modèle généré pour {schema_name!r}")
    module_name, class_name = target.split(":")
    return getattr(import_module(f"{package}.{module_name}"), class_name)
