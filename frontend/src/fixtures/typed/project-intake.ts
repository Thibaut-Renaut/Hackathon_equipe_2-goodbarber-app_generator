// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/project-intake.json
import type { ProjectIntake } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "created_at": "2026-12-10T09:00:00Z",
  "entity_name": "Hôtel Les Jardins du Golfe (FICTIF - fixture)",
  "description": "Hôtel 3 étoiles fictif servant de jeu de test.",
  "urls": [
    "https://jardins-du-golfe.example/"
  ],
  "references": [
    {
      "kind": "open_data_dataset",
      "value": "ghtwns803tm5tleerlhqnwdx",
      "note": "Hébergements collectifs classés en France (data.corsica)"
    }
  ],
  "organization_type_hint": "tourism",
  "location_hint": "Porticcio, Corse-du-Sud",
  "country": "FR",
  "language": "fr",
  "run_settings": {
    "mode": "live",
    "replay_run_id": null,
    "autonomy": "review_before_sync",
    "limits_profile": "demo",
    "max_cost_usd": 3,
    "goodbarber_app_ref": null
  }
} satisfies ProjectIntake
