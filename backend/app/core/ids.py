"""Identifiants typés `<préfixe>_<ULID>`.

Les préfixes autorisés sont lus dans schemas/common.schema.json ($defs/*Id, motif ^<préfixe>_…) :
ils ne sont pas redéfinis ici. Seuls les services créent des identifiants, jamais le LLM.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache

from ulid import ULID

from app.core.config import get_settings

_PATTERN = re.compile(r"^\^([a-z]+)_")


@lru_cache
def allowed_prefixes() -> frozenset[str]:
    common = json.loads((get_settings().schemas_dir / "common.schema.json").read_text(encoding="utf-8"))
    prefixes = set()
    for name, definition in common["$defs"].items():
        if name.endswith("Id") and isinstance(definition.get("pattern"), str):
            match = _PATTERN.match(definition["pattern"])
            if match:
                prefixes.add(match.group(1))
    return frozenset(prefixes)


def new_id(prefix: str) -> str:
    if prefix not in allowed_prefixes():
        raise ValueError(f"Préfixe d'identifiant inconnu : {prefix!r} (voir common.schema.json)")
    return f"{prefix}_{ULID()}"
