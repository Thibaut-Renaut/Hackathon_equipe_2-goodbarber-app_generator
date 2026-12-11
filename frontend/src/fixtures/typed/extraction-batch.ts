// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/extraction-batch.json
import type { ExtractionBatch } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "document_id": "doc_home",
  "chunk_id": "chk_home_1",
  "heading_path": [
    "Bienvenue"
  ],
  "char_range": [
    0,
    4200
  ],
  "extraction_status": "completed",
  "fact_refs": [
    "fact_name",
    "fact_stars",
    "fact_phone"
  ],
  "families_checked": [
    "identity",
    "contact",
    "offerings",
    "audiences",
    "positioning"
  ],
  "families_with_findings": [
    "identity",
    "contact"
  ],
  "quotes_rejected": 1,
  "repair_attempts": 0,
  "unresolved_entities": [],
  "contradiction_refs": [],
  "llm_call": {
    "model": "TO_FILL_MODEL_ID",
    "prompt_file": "agent_prompts/fact_extractor.md@1.0.0",
    "input_tokens": 2100,
    "output_tokens": 640,
    "duration_ms": 5200
  },
  "warnings": [
    "1 quote not found verbatim in chunk -> fact dropped"
  ],
  "failure_reason": null
} satisfies ExtractionBatch
