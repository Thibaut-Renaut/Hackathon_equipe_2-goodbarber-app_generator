// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/run-metrics.json
import type { RunMetrics } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "run_id": "run_demo1",
  "mode": "live",
  "limits_profile": "demo",
  "started_at": "2026-12-10T09:00:00Z",
  "finished_at": "2026-12-10T09:06:30Z",
  "steps": [
    {
      "node": "crawl",
      "status": "completed",
      "started_at": "2026-12-10T09:02:00Z",
      "duration_ms": 40000,
      "human_wait_ms": 0,
      "llm_calls": 0,
      "input_tokens": 0,
      "output_tokens": 0,
      "cost_usd": 0.02,
      "provider_calls": {
        "firecrawl_scrape": 3
      }
    },
    {
      "node": "semantic_extraction",
      "status": "completed",
      "started_at": "2026-12-10T09:02:45Z",
      "duration_ms": 60000,
      "human_wait_ms": 0,
      "llm_calls": 12,
      "input_tokens": 30000,
      "output_tokens": 8000,
      "cost_usd": null,
      "provider_calls": {}
    }
  ],
  "totals": {
    "duration_ms": 390000,
    "machine_duration_ms": 330000,
    "human_interventions": 1,
    "llm_calls": 20,
    "input_tokens": 60000,
    "output_tokens": 15000,
    "cost_usd": null,
    "cost_breakdown": {}
  },
  "pricing_ref": "config/pricing.json@TO_FILL"
} satisfies RunMetrics
