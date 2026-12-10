// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/agent-result.json
import type { AgentResult } from '../../types/generated'

export default {
  "schema_version": "2.1.0",
  "project_id": "prj_demo",
  "run_id": "run_demo1",
  "node_id": "competitive_intelligence",
  "output_type": "competitive_intelligence",
  "artifact_ref": "competitive_intelligence:v1",
  "status": "completed_with_warnings",
  "created_at": "2026-12-10T09:04:00Z",
  "data": {
    "schema_version": "2.0.0",
    "project_id": "prj_demo",
    "market_context": [],
    "entities": [],
    "opportunities": [],
    "limitations": [
      "Module désactivé dans le profil demo (P2)."
    ]
  },
  "warnings": [
    "disabled in demo profile"
  ],
  "errors": [],
  "metrics": {
    "duration_ms": 3,
    "llm_calls": 0,
    "input_tokens": 0,
    "output_tokens": 0,
    "cost_usd": 0
  }
} satisfies AgentResult
