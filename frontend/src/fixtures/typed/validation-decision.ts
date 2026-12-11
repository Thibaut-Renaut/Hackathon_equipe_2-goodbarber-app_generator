// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/validation-decision.json
import type { ValidationDecision } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "decision_id": "val_sync_1",
  "project_id": "prj_demo",
  "target_type": "goodbarber_sync_plan",
  "target_ref": "goodbarber_sync_plan:v1",
  "decision": "approved",
  "decided_by": {
    "kind": "human",
    "reviewer": "demo-operator",
    "policy_rule": null
  },
  "created_at": "2026-12-10T10:59:00Z",
  "comments": [
    "Diff relu"
  ],
  "patches": [],
  "resulting_version": null,
  "resume_node": "goodbarber_sync"
} satisfies ValidationDecision
