// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/workflow-event.json
import type { WorkflowEvent } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "run_id": "run_demo1",
  "seq": 42,
  "ts": "2026-12-10T09:03:10Z",
  "type": "facts_extracted",
  "node": "semantic_extraction",
  "message": "9 faits extraits de la page d'accueil (1 citation rejetée)",
  "artifact_ref": null,
  "data": {
    "document_id": "doc_home",
    "facts": 9,
    "quotes_rejected": 1
  }
} satisfies WorkflowEvent
