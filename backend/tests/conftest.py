from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[2]
SCHEMAS = REPO / "schemas"
EXAMPLES = SCHEMAS / "examples"
# Exemples dont la base n'est pas dans examples/valid (même règle que tools/validate_kit.py)
EXAMPLE_OVERRIDES = {"tool-policy": REPO / "config" / "tool_policies.json"}


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def example_path(schema: str) -> Path:
    if schema in EXAMPLE_OVERRIDES:
        return EXAMPLE_OVERRIDES[schema]
    folder = "llm" if schema.startswith("llm-") else "valid"
    return EXAMPLES / folder / f"{schema}.json"


def apply_patch(doc, ops):
    """RFC 6902 minimal (add/replace/remove), identique à tools/validate_kit.py."""
    doc = copy.deepcopy(doc)
    for op in ops:
        parts = [p.replace("~1", "/").replace("~0", "~") for p in op["path"].split("/")[1:]]
        parent = doc
        for key in parts[:-1]:
            parent = parent[int(key)] if isinstance(parent, list) else parent[key]
        last = parts[-1]
        if isinstance(parent, list):
            idx = int(last) if last != "-" else len(parent)
            if op["op"] == "remove":
                parent.pop(idx)
            elif op["op"] == "add":
                parent.insert(idx, op["value"])
            else:
                parent[idx] = op["value"]
        elif op["op"] == "remove":
            del parent[last]
        else:
            parent[last] = op["value"]
    return doc


@pytest.fixture(autouse=True)
def _no_real_env_file(monkeypatch, tmp_path):
    """Les tests n'utilisent jamais le .env réel de la machine."""
    from app.core import config

    monkeypatch.setitem(config.Settings.model_config, "env_file", tmp_path / "absent.env")
    config.get_settings.cache_clear()
    yield
    config.get_settings.cache_clear()
