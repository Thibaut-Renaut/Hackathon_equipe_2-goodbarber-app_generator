"""Artefacts versionnés et immuables : data/projects/<id>/artifacts/<type>/v<N>.json + ligne `artifacts`.

Une version écrite n'est jamais réécrite : toute modification produit v<N+1>. Chaque document est validé
contre son schéma avant écriture ; à la lecture, le sha256 est vérifié (fichier altéré ⇒ erreur).
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.contracts.schema_registry import validate
from app.core.config import get_settings
from app.core.errors import AppError, ErrorCode
from app.storage.files import ProjectPaths, atomic_write_bytes, json_bytes, sha256_bytes
from app.storage.models import Artifact, Project

ARTIFACT_STATUSES = ("draft", "approved", "rejected", "superseded")


def _artifact_types() -> tuple[str, ...]:
    """Types autorisés = ceux de common.schema.json $defs/ArtifactRef (pas de liste recopiée ici)."""
    common = json.loads((get_settings().schemas_dir / "common.schema.json").read_text(encoding="utf-8"))
    pattern = common["$defs"]["ArtifactRef"]["pattern"]
    return tuple(re.match(r"^\^\(([^)]*)\)", pattern).group(1).split("|"))


def schema_for(artifact_type: str) -> str:
    return artifact_type.replace("_", "-")


def ensure_project(session: Session, project_id: str) -> None:
    if session.get(Project, project_id) is None:
        session.add(Project(project_id=project_id))
        session.flush()


class ArtifactStore:
    def __init__(self, session_factory: sessionmaker[Session], *, root: Path | None = None) -> None:
        self.sessions = session_factory
        self.root = root
        self.types = _artifact_types()

    def _check_type(self, artifact_type: str) -> None:
        if artifact_type not in self.types:
            raise AppError(ErrorCode.schema_validation, f"Type d'artefact inconnu : {artifact_type!r}", False)

    def save(
        self, project_id: str, artifact_type: str, data: dict[str, Any], *, status: str = "draft"
    ) -> str:
        self._check_type(artifact_type)
        if status not in ARTIFACT_STATUSES:
            raise AppError(ErrorCode.internal, f"Statut d'artefact inconnu : {status!r}", False)
        errors = validate(schema_for(artifact_type), data)
        if errors:
            raise AppError(
                ErrorCode.schema_validation,
                f"{artifact_type} invalide ({len(errors)} erreur(s)) : " + " ; ".join(errors[:5]),
                False,
            )
        if data.get("project_id") not in (None, project_id):
            raise AppError(
                ErrorCode.schema_validation, "project_id du document différent du projet cible", False
            )
        paths = ProjectPaths(project_id, self.root)
        payload = json_bytes(data)
        for _attempt in range(3):  # course entre deux écritures de la même version : on réessaie avec N+1
            try:
                with self.sessions.begin() as session:
                    ensure_project(session, project_id)
                    current = session.scalar(
                        select(func.max(Artifact.version)).where(
                            Artifact.project_id == project_id, Artifact.artifact_type == artifact_type
                        )
                    )
                    version = (current or 0) + 1
                    path = paths.artifacts / artifact_type / f"v{version}.json"
                    session.add(
                        Artifact(
                            project_id=project_id,
                            artifact_type=artifact_type,
                            version=version,
                            path=paths.relative(path),
                            sha256=sha256_bytes(payload),
                            status=status,
                        )
                    )
                    session.flush()  # réserve la version (contrainte unique) avant d'écrire le fichier
                    atomic_write_bytes(path, payload, exclusive=True)
            except IntegrityError:
                continue
            return f"{artifact_type}:v{version}"
        raise AppError(ErrorCode.internal, "Écriture concurrente de l'artefact : réessayer", True)

    def _row(self, session: Session, project_id: str, ref: str) -> Artifact:
        match = re.fullmatch(r"([a-z_]+):v([0-9]+)", ref)
        if not match:
            raise AppError(ErrorCode.not_found, f"Référence d'artefact invalide : {ref!r}", False)
        row = session.scalar(
            select(Artifact).where(
                Artifact.project_id == project_id,
                Artifact.artifact_type == match.group(1),
                Artifact.version == int(match.group(2)),
            )
        )
        if row is None:
            raise AppError(ErrorCode.not_found, f"Artefact introuvable : {ref}", False)
        return row

    def load(self, ref: str, project_id: str) -> dict[str, Any]:
        with self.sessions() as session:
            row = self._row(session, project_id, ref)
        raw = (ProjectPaths(project_id, self.root).root / row.path).read_bytes()
        if sha256_bytes(raw) != row.sha256:
            raise AppError(ErrorCode.internal, f"Artefact altéré sur disque (sha256) : {ref}", False)
        return json.loads(raw)

    def status(self, ref: str, project_id: str) -> str:
        with self.sessions() as session:
            return self._row(session, project_id, ref).status

    def set_status(self, ref: str, project_id: str, status: str) -> None:
        """Seul le statut change (approbation, remplacement) : le contenu de la version reste immuable."""
        if status not in ARTIFACT_STATUSES:
            raise AppError(ErrorCode.internal, f"Statut d'artefact inconnu : {status!r}", False)
        with self.sessions.begin() as session:
            self._row(session, project_id, ref).status = status

    def list_versions(self, project_id: str, artifact_type: str) -> list[str]:
        self._check_type(artifact_type)
        with self.sessions() as session:
            versions = session.scalars(
                select(Artifact.version)
                .where(Artifact.project_id == project_id, Artifact.artifact_type == artifact_type)
                .order_by(Artifact.version)
            ).all()
        return [f"{artifact_type}:v{v}" for v in versions]

    def latest(self, project_id: str, artifact_type: str) -> str | None:
        versions = self.list_versions(project_id, artifact_type)
        return versions[-1] if versions else None
