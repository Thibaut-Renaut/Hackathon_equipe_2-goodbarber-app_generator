"""Arborescence d'un projet sur disque et écritures atomiques (fichier temporaire + os.replace)."""

from __future__ import annotations

import hashlib
import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode

_PROJECT_ID = re.compile(r"^prj_[A-Za-z0-9_-]+$")
SUBDIRS = ("raw", "md", "structured", "styles", "shots", "assets", "artifacts")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def atomic_write_bytes(path: Path, data: bytes, *, exclusive: bool = False) -> str:
    """Écrit `data` d'un bloc. `exclusive` : refuse d'écraser un fichier existant. Retourne le sha256."""
    path.parent.mkdir(parents=True, exist_ok=True)
    if exclusive and path.exists():
        raise AppError(ErrorCode.internal, f"Fichier déjà écrit, écrasement refusé : {path.name}", False)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        if exclusive:
            os.link(tmp, path)  # échoue si le fichier est apparu entre-temps
            os.unlink(tmp)
        else:
            os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise
    return sha256_bytes(data)


def atomic_write_json(path: Path, data: Any, *, exclusive: bool = False) -> str:
    return atomic_write_bytes(path, json_bytes(data), exclusive=exclusive)


def json_bytes(data: Any) -> bytes:
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


class ProjectPaths:
    """data/projects/<project_id>/{raw,md,structured,styles,shots,assets,artifacts}/ ; le corpus brut n'est
    jamais supprimé par le code."""

    def __init__(self, project_id: str, root: Path | None = None) -> None:
        if not _PROJECT_ID.match(project_id):
            raise AppError(ErrorCode.internal, f"project_id invalide : {project_id!r}", False)
        self.project_id = project_id
        self.root = (root or get_settings().data_dir) / "projects" / project_id

    def __getattr__(self, name: str) -> Path:
        if name in SUBDIRS:
            return self.root / name
        raise AttributeError(name)

    def ensure(self) -> ProjectPaths:
        for sub in SUBDIRS:
            (self.root / sub).mkdir(parents=True, exist_ok=True)
        return self

    def relative(self, path: Path) -> str:
        return path.relative_to(self.root).as_posix()
