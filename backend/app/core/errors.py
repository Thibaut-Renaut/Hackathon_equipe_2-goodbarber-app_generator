"""Erreurs normalisées. Codes = enum du schéma agent-result (modèle généré), jamais recopiés."""

from __future__ import annotations

from dataclasses import dataclass

from app.contracts.generated.agent_result_schema import Code as ErrorCode

__all__ = ["AppError", "ErrorCode"]


@dataclass
class AppError(Exception):
    code: ErrorCode
    message: str
    retryable: bool = False
    provider: str | None = None

    def __post_init__(self) -> None:
        super().__init__(f"[{self.code.value}] {self.message}")

    def to_dict(self) -> dict:
        """Forme attendue dans agent-result.errors[]."""
        return {
            "code": self.code.value,
            "message": self.message,
            "retryable": self.retryable,
            "provider": self.provider,
        }
