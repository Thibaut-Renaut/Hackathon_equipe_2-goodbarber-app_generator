# P01 — Contrats de données et base locale

## Mission
Implémenter les contrats de `schemas/` et la persistance SQLite. Les schémas JSON fournis sont la source de vérité ; ne pas inventer des formats concurrents.

## Stack
Pydantic v2, SQLAlchemy 2, SQLite WAL, Alembic, FTS5 si disponible.

## À construire
- modèles Pydantic correspondant aux JSON Schemas ;
- validation stricte et sérialisation ;
- tables projets, sources, documents, assets, facts, contradictions, Business DNA versions, AppBlueprint versions, workflow runs, validation decisions, GoodBarber mappings, events ;
- stockage de chemins de fichiers, pas de blobs lourds dans SQLite ;
- migrations Alembic ;
- repository pattern simple ;
- tests de round-trip et données invalides.

## Contraintes
- IDs stables et relations explicites ;
- timestamps timezone-aware ISO 8601 ;
- préserver les versions historiques ;
- aucune suppression destructive automatique ;
- ne pas stocker de clés API en base ;
- les sorties LLM doivent passer par validation Pydantic avant persistance.

## Critères d'acceptation
- chaque schéma JSON a un test valide et plusieurs tests invalides ;
- migration initiale reproductible ;
- SQLite WAL configuré ;
- tests CRUD et relations ;
- FTS5 activé ou fallback documenté ;
- aucune logique d'agent dans les repositories.
