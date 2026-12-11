"""Réglages applicatifs : chemins du dépôt, secrets (variables d'environnement) et fichiers config/*.json.

Les fichiers de config/ sont la seule source des réglages : ils sont chargés tels quels, jamais recopiés ici.
"""

from __future__ import annotations

import json
from functools import cached_property, lru_cache
from pathlib import Path
from typing import Any

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", env_file_encoding="utf-8", extra="ignore")

    # Chemins (surchargeables pour les tests)
    repo_root: Path = REPO_ROOT
    schemas_dir: Path = REPO_ROOT / "schemas"
    config_dir: Path = REPO_ROOT / "config"
    agent_prompts_dir: Path = REPO_ROOT / "agent_prompts"
    data_dir: Path = REPO_ROOT / "data"

    # Secrets : jamais loggés (SecretStr + filtre de app.core.logging)
    exa_api_key: SecretStr | None = None
    tavily_api_key: SecretStr | None = None
    firecrawl_api_key: SecretStr | None = None
    openai_api_key: SecretStr | None = None
    anthropic_api_key: SecretStr | None = None
    goodbarber_api_key: SecretStr | None = None
    goodbarber_app_id: str | None = None
    langsmith_api_key: SecretStr | None = None
    langsmith_tracing: bool = False
    langsmith_project: str | None = None
    langsmith_endpoint: str | None = None

    log_level: str = "INFO"
    # Studio de Thibaut (Vite) : /demo y renvoie vers le parcours /generate (ADR-085)
    studio_url: str = "http://localhost:5173"

    @cached_property
    def config(self) -> dict[str, Any]:
        """Contenu de config/*.json, indexé par nom de fichier sans extension (ex. config["limits"])."""
        return {
            p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(self.config_dir.glob("*.json"))
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
