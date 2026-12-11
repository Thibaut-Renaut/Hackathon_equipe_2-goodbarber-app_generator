// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/knowledge-fact.json
import type { KnowledgeFact } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "fact_id": "fact_stars",
  "project_id": "prj_demo",
  "created_at": "2026-12-10T09:03:00Z",
  "subject": {
    "entity_id": "target",
    "label": "Hôtel Les Jardins du Golfe",
    "entity_type": "target_entity"
  },
  "family": "identity",
  "predicate": "star_rating",
  "value": "3 étoiles",
  "value_type": "text",
  "normalized_value": 3,
  "unit": "stars",
  "language": "fr",
  "fact_kind": "observed",
  "verification_status": "corroborated",
  "valid_from": null,
  "valid_to": null,
  "evidence": [
    {
      "document_id": "doc_home",
      "source_id": "src_site",
      "chunk_id": "chk_home_1",
      "quote": "Hôtel 3 étoiles face au golfe d'Ajaccio",
      "start_offset": 120,
      "end_offset": 159,
      "heading_path": [
        "Bienvenue"
      ],
      "quote_verified": true
    }
  ],
  "provenance": [
    {
      "source_id": "src_site",
      "document_id": "doc_home",
      "extraction_method": "llm",
      "collected_at": "2026-12-10T09:02:10Z",
      "published_at": null,
      "canonical_url": "https://jardins-du-golfe.example/",
      "agent_prompt_version": "agent_prompts/fact_extractor.md@1.0.0"
    }
  ],
  "inference": null,
  "user_input": null,
  "confidence": {
    "score": 0.93,
    "factors": [
      {
        "factor": "source_officiality",
        "value": 1,
        "note": "site officiel"
      },
      {
        "factor": "quote_verified",
        "value": 1,
        "note": null
      },
      {
        "factor": "open_data_match",
        "value": 1,
        "note": "classement data.corsica : 3 étoiles (fact_stars_od)"
      }
    ],
    "calibration_note": "heuristique non calibrée"
  },
  "relevance": null,
  "contradiction_group_id": null,
  "duplicate_of": null,
  "corroborated_by": [
    "fact_stars_od"
  ],
  "sensitivity": "public",
  "notes": []
} satisfies KnowledgeFact
