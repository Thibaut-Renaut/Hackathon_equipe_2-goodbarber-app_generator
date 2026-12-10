"""Tables SQLite. Les objets complets restent en JSON (colonne `data`) ; seules les colonnes de filtre sont
extraites. Pas de blob lourd en base : les fichiers sont sur disque (chemin + sha256). Aucune clé API ici."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import JSON, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utcnow() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


class Base(DeclarativeBase):
    type_annotation_map = {dict[str, Any]: JSON}


class Project(Base):
    __tablename__ = "projects"
    project_id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str | None] = mapped_column(String)
    created_at: Mapped[str] = mapped_column(String, default=utcnow)


class Run(Base):
    __tablename__ = "runs"
    run_id: Mapped[str] = mapped_column(String, primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.project_id"), index=True)
    mode: Mapped[str] = mapped_column(String, default="live")
    limits_profile: Mapped[str] = mapped_column(String, default="demo")
    status: Mapped[str] = mapped_column(String, default="running")
    started_at: Mapped[str] = mapped_column(String, default=utcnow)
    finished_at: Mapped[str | None] = mapped_column(String)


class Artifact(Base):
    __tablename__ = "artifacts"
    __table_args__ = (UniqueConstraint("project_id", "artifact_type", "version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.project_id"), index=True)
    artifact_type: Mapped[str] = mapped_column(String, index=True)
    version: Mapped[int] = mapped_column(Integer)
    path: Mapped[str] = mapped_column(Text)
    sha256: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String, default="draft")
    created_at: Mapped[str] = mapped_column(String, default=utcnow)


class Source(Base):
    __tablename__ = "sources"
    source_id: Mapped[str] = mapped_column(String, primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.project_id"), index=True)
    url: Mapped[str] = mapped_column(Text)
    domain: Mapped[str] = mapped_column(String, index=True)
    status: Mapped[str] = mapped_column(String, index=True)
    data: Mapped[dict[str, Any]]
    updated_at: Mapped[str] = mapped_column(String, default=utcnow)


class Document(Base):
    __tablename__ = "documents"
    document_id: Mapped[str] = mapped_column(String, primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.project_id"), index=True)
    source_id: Mapped[str] = mapped_column(String, index=True)
    url: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String, index=True)
    data: Mapped[dict[str, Any]]
    updated_at: Mapped[str] = mapped_column(String, default=utcnow)


class Fact(Base):
    __tablename__ = "facts"
    fact_id: Mapped[str] = mapped_column(String, primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.project_id"), index=True)
    family: Mapped[str] = mapped_column(String, index=True)
    predicate: Mapped[str] = mapped_column(String, index=True)
    fact_kind: Mapped[str] = mapped_column(String, index=True)
    verification_status: Mapped[str] = mapped_column(String, index=True)
    confidence_score: Mapped[float | None] = mapped_column(Float, index=True)
    data: Mapped[dict[str, Any]]
    updated_at: Mapped[str] = mapped_column(String, default=utcnow)


class Asset(Base):
    __tablename__ = "assets"
    asset_id: Mapped[str] = mapped_column(String, primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.project_id"), index=True)
    asset_type: Mapped[str] = mapped_column(String, index=True)
    data: Mapped[dict[str, Any]]
    updated_at: Mapped[str] = mapped_column(String, default=utcnow)


class EventRow(Base):
    __tablename__ = "events"
    __table_args__ = (UniqueConstraint("run_id", "seq"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[str] = mapped_column(String, index=True)
    seq: Mapped[int] = mapped_column(Integer)
    ts: Mapped[str] = mapped_column(String)
    type: Mapped[str] = mapped_column(String)
    node: Mapped[str] = mapped_column(String)
    data: Mapped[dict[str, Any]]


class ValidationDecisionRow(Base):
    __tablename__ = "validation_decisions"
    decision_id: Mapped[str] = mapped_column(String, primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.project_id"), index=True)
    data: Mapped[dict[str, Any]]
    created_at: Mapped[str] = mapped_column(String, default=utcnow)


class SyncOperationRow(Base):
    __tablename__ = "sync_operations"
    operation_id: Mapped[str] = mapped_column(String, primary_key=True)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.project_id"), index=True)
    idempotency_key: Mapped[str] = mapped_column(String, unique=True)
    status: Mapped[str] = mapped_column(String, index=True)
    data: Mapped[dict[str, Any]]
    updated_at: Mapped[str] = mapped_column(String, default=utcnow)
