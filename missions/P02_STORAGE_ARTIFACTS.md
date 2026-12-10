# P02 — Stockage, artefacts versionnés, événements, coûts

> **État (2026-12-10)** — ✅ fait (branche `p02-storage`) : db, modèles, ProjectPaths (écriture atomique), ArtifactStore, dépôts faits/sources/documents/assets, EventBus (JSONL + reprise), CostTracker (run-metrics). Les tables `validation_decisions` et `sync_operations` sont créées ; leurs services viennent avec P09/P10.

## Mission
Fournir la couche de persistance et les services transverses utilisés par tous les nœuds.

## Lire d'abord
`CLAUDE.md`, `docs/ARCHITECTURE.md` §7, schémas `agent-result`, `workflow-event`, `run-metrics`, `knowledge-fact`, `source-document`.

## Périmètre
```
backend/app/storage/db.py            # engine SQLite (WAL, foreign_keys=ON), session factory, create_all
backend/app/storage/models.py        # tables : projects, runs, artifacts, sources, documents, facts, assets, events, validation_decisions, sync_operations
backend/app/storage/files.py         # ProjectPaths(project_id) : raw/, md/, structured/, styles/, shots/, assets/, artifacts/ ; écriture atomique
backend/app/storage/artifacts.py     # ArtifactStore
backend/app/storage/repositories.py  # FactRepository, SourceRepository, DocumentRepository, AssetRepository
backend/app/core/events.py           # EventBus
backend/app/core/costs.py            # CostTracker
backend/tests/storage/…
```

## Interfaces imposées
```python
class ArtifactStore:
    def save(self, project_id: str, artifact_type: str, data: dict, *, status: str = "draft") -> str: ...
        # valide data contre le schéma (schema_registry) ; version = max+1 ; écrit artifacts/<type>/v<N>.json ; retourne "<type>:v<N>"
    def load(self, ref: str, project_id: str) -> dict: ...
    def latest(self, project_id: str, artifact_type: str) -> str | None: ...
    def list_versions(self, project_id: str, artifact_type: str) -> list[str]: ...
    # jamais d'écrasement : une version écrite est immuable

class FactRepository:
    def add_many(self, facts: list[dict]) -> None: ...           # valide chaque fait (knowledge-fact)
    def get(self, fact_id: str) -> dict: ...
    def exists(self, fact_ids: list[str]) -> dict[str, bool]: ...
    def query(self, project_id: str, *, families=None, fact_kind=None, min_confidence=None, exclude_status=("rejected",)) -> list[dict]: ...
    def update_status(self, fact_id: str, **fields) -> None: ...   # relevance, verification_status, duplicate_of, contradiction_group_id… (jamais delete)

class EventBus:
    async def publish(self, run_id: str, type: str, node: str, message: str, *, artifact_ref=None, data=None) -> dict: ...
        # seq monotone par run ; persiste en base + data/runs/<run_id>/events.jsonl ; valide workflow-event
    async def subscribe(self, run_id: str, last_seq: int = 0) -> AsyncIterator[dict]: ...

class CostTracker:
    def record_llm(self, run_id, node, model, input_tokens, output_tokens, duration_ms) -> None: ...
    def record_provider(self, run_id, node, provider_call: str, count: int = 1) -> None: ...
    def check_budget(self, run_id) -> None: ...   # lève AppError("budget_exceeded") si max_cost_usd dépassé
    def snapshot(self, run_id) -> dict: ...       # conforme à run-metrics ; coût null si prix absent de config/pricing.json
```
Règles reprises de la v1 : IDs stables et relations explicites ; timestamps ISO 8601 **avec fuseau** (UTC) ; versions historiques préservées ; aucune suppression destructive automatique ; aucune clé API en base ; toute sortie LLM validée avant persistance ; aucune logique d'agent dans les repositories ; pas de blobs lourds en base (chemins + hash).

Table `facts` : colonnes indexées (`fact_id`, `project_id`, `family`, `predicate`, `fact_kind`, `verification_status`, `confidence_score`) + colonne JSON du fait complet.

## Tests
- Round-trip de chaque artefact exemple ; refus d'un artefact invalide (avec message lisible).
- Versions immuables (save deux fois ⇒ v1 et v2, v1 inchangée).
- `FactRepository.update_status` ne supprime jamais.
- `EventBus` : seq monotone ; reprise depuis `last_seq`.
- `CostTracker` : coût null si prix inconnu ; budget dépassé ⇒ erreur.

## Commande
```powershell
cd backend; uv run pytest -q tests/storage
```

## Stop conditions
Besoin d'une migration de schéma de base ou d'une dépendance hors liste P00.
