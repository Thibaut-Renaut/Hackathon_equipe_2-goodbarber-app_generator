"""Accès GoodBarber : seules les capacités vérifiées au spike P01 (docs/GOODBARBER_FINDINGS.md)."""

from app.providers.goodbarber.builder import (
    GoodBarberBuilderClient,
    app_target,
    navigation_target,
    section_target,
)

__all__ = ["GoodBarberBuilderClient", "app_target", "navigation_target", "section_target"]
