"""Dépôts des objets unitaires (faits, sources, documents, assets). Aucune logique d'agent ici.

Règle commune : on ne supprime jamais ; les changements passent par des statuts. Toute écriture est validée
contre le schéma correspondant avant d'être enregistrée.
"""

from __future__ import annotations

import copy
from collections.abc import Iterable
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.contracts.schema_registry import validate
from app.core.errors import AppError, ErrorCode
from app.storage.artifacts import ensure_project
from app.storage.models import Asset, Document, Fact, Source, utcnow


def _check(schema: str, doc: dict[str, Any], label: str) -> None:
    errors = validate(schema, doc)
    if errors:
        raise AppError(ErrorCode.schema_validation, f"{label} invalide : " + " ; ".join(errors[:5]), False)


def _confidence(fact: dict[str, Any]) -> float | None:
    conf = fact.get("confidence")
    return conf.get("score") if isinstance(conf, dict) else None


class FactRepository:
    # Champs modifiables après extraction (consolidation, vérification). Le contenu observé ne change pas.
    UPDATABLE = frozenset(
        {
            "relevance",
            "verification_status",
            "duplicate_of",
            "contradiction_group_id",
            "corroborated_by",
            "confidence",
            "sensitivity",
            "notes",
        }
    )

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self.sessions = session_factory

    def add_many(self, facts: list[dict[str, Any]]) -> None:
        for fact in facts:
            _check("knowledge-fact", fact, f"Fait {fact.get('fact_id')}")
        try:
            with self.sessions.begin() as session:
                for project_id in {f["project_id"] for f in facts}:
                    ensure_project(session, project_id)
                for fact in facts:
                    session.add(
                        Fact(
                            fact_id=fact["fact_id"],
                            project_id=fact["project_id"],
                            family=fact["family"],
                            predicate=fact["predicate"],
                            fact_kind=fact["fact_kind"],
                            verification_status=fact["verification_status"],
                            confidence_score=_confidence(fact),
                            data=fact,
                        )
                    )
        except IntegrityError as exc:
            raise AppError(
                ErrorCode.internal, "fact_id déjà enregistré (un fait n'est jamais réécrit)", False
            ) from exc

    def get(self, fact_id: str) -> dict[str, Any]:
        with self.sessions() as session:
            row = session.get(Fact, fact_id)
            if row is None:
                raise AppError(ErrorCode.not_found, f"Fait introuvable : {fact_id}", False)
            return copy.deepcopy(row.data)

    def exists(self, fact_ids: Iterable[str]) -> dict[str, bool]:
        ids = list(fact_ids)
        with self.sessions() as session:
            found = set(session.scalars(select(Fact.fact_id).where(Fact.fact_id.in_(ids))).all())
        return {fid: fid in found for fid in ids}

    def query(
        self,
        project_id: str,
        *,
        families: Iterable[str] | None = None,
        fact_kind: str | Iterable[str] | None = None,
        min_confidence: float | None = None,
        exclude_status: Iterable[str] = ("rejected",),
    ) -> list[dict[str, Any]]:
        stmt = select(Fact).where(Fact.project_id == project_id)
        if families:
            stmt = stmt.where(Fact.family.in_(list(families)))
        if fact_kind:
            kinds = [fact_kind] if isinstance(fact_kind, str) else list(fact_kind)
            stmt = stmt.where(Fact.fact_kind.in_(kinds))
        if min_confidence is not None:
            stmt = stmt.where(Fact.confidence_score >= min_confidence)
        excluded = list(exclude_status or ())
        if excluded:
            stmt = stmt.where(Fact.verification_status.not_in(excluded))
        with self.sessions() as session:
            return [copy.deepcopy(r.data) for r in session.scalars(stmt.order_by(Fact.fact_id)).all()]

    def update_status(self, fact_id: str, **fields: Any) -> dict[str, Any]:
        unknown = set(fields) - self.UPDATABLE
        if unknown:
            raise AppError(ErrorCode.internal, f"Champs non modifiables : {sorted(unknown)}", False)
        with self.sessions.begin() as session:
            row = session.get(Fact, fact_id)
            if row is None:
                raise AppError(ErrorCode.not_found, f"Fait introuvable : {fact_id}", False)
            updated = {**copy.deepcopy(row.data), **fields}
            _check("knowledge-fact", updated, f"Fait {fact_id}")
            row.data = updated
            row.verification_status = updated["verification_status"]
            row.confidence_score = _confidence(updated)
            row.updated_at = utcnow()
            return copy.deepcopy(updated)


class _JsonRepository:
    """Base des dépôts sources / documents / assets : objet JSON complet + colonnes de filtre."""

    model: type
    id_field: str

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self.sessions = session_factory

    def _columns(self, obj: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError

    def _validate(self, obj: dict[str, Any]) -> None:
        raise NotImplementedError

    def upsert(self, project_id: str, obj: dict[str, Any]) -> None:
        """Ajoute ou met à jour (jamais de suppression) : l'objet remplace la version précédente en base ;
        les fichiers bruts qu'il référence restent sur disque."""
        self._validate(obj)
        with self.sessions.begin() as session:
            ensure_project(session, project_id)
            row = session.get(self.model, obj[self.id_field])
            columns = {"project_id": project_id, **self._columns(obj), "data": obj, "updated_at": utcnow()}
            if row is None:
                session.add(self.model(**{self.id_field: obj[self.id_field]}, **columns))
            else:
                if row.project_id != project_id:
                    raise AppError(
                        ErrorCode.internal, f"{obj[self.id_field]} appartient à un autre projet", False
                    )
                for key, value in columns.items():
                    setattr(row, key, value)

    def get(self, object_id: str) -> dict[str, Any]:
        with self.sessions() as session:
            row = session.get(self.model, object_id)
            if row is None:
                raise AppError(ErrorCode.not_found, f"Introuvable : {object_id}", False)
            return copy.deepcopy(row.data)

    def list(self, project_id: str, **filters: Any) -> list[dict[str, Any]]:
        stmt = select(self.model).where(self.model.project_id == project_id)
        for column, value in filters.items():
            if value is not None:
                stmt = stmt.where(getattr(self.model, column) == value)
        with self.sessions() as session:
            return [copy.deepcopy(r.data) for r in session.scalars(stmt).all()]


class SourceRepository(_JsonRepository):
    """Une entrée de source-registry.sources[] (pas de schéma propre : champs obligatoires vérifiés)."""

    model, id_field = Source, "source_id"
    REQUIRED = (
        "source_id",
        "url",
        "domain",
        "source_type",
        "discovery_method",
        "status",
        "relevance",
        "relevance_reason",
    )

    def _validate(self, obj: dict[str, Any]) -> None:
        missing = [k for k in self.REQUIRED if k not in obj]
        if missing:
            raise AppError(
                ErrorCode.schema_validation, f"Source invalide, champs manquants : {missing}", False
            )

    def _columns(self, obj: dict[str, Any]) -> dict[str, Any]:
        return {"url": obj["url"], "domain": obj["domain"], "status": obj["status"]}


class DocumentRepository(_JsonRepository):
    model, id_field = Document, "document_id"

    def _validate(self, obj: dict[str, Any]) -> None:
        _check("source-document", obj, f"Document {obj.get('document_id')}")

    def _columns(self, obj: dict[str, Any]) -> dict[str, Any]:
        return {"source_id": obj["source_id"], "url": obj["url"], "status": obj["status"]}


class AssetRepository(_JsonRepository):
    """Une entrée de asset-inventory.assets[] (champs obligatoires vérifiés)."""

    model, id_field = Asset, "asset_id"
    REQUIRED = (
        "asset_id",
        "source_document_id",
        "source_url",
        "asset_type",
        "detected_metadata",
        "reuse_status",
        "download_status",
    )

    def _validate(self, obj: dict[str, Any]) -> None:
        missing = [k for k in self.REQUIRED if k not in obj]
        if missing:
            raise AppError(
                ErrorCode.schema_validation, f"Asset invalide, champs manquants : {missing}", False
            )

    def _columns(self, obj: dict[str, Any]) -> dict[str, Any]:
        return {"asset_type": obj["asset_type"]}
