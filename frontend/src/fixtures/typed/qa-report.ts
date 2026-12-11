// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/qa-report.json
import type { QaReport } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "run_id": "run_demo1",
  "created_at": "2026-12-10T11:05:00Z",
  "blueprint_ref": "app_blueprint:v1",
  "sync_plan_ref": "goodbarber_sync_plan:v1",
  "overall_status": "passed_with_warnings",
  "readiness_score": 87.5,
  "checks": [
    {
      "check_id": "prov.observed_have_evidence",
      "category": "provenance",
      "method": "rule",
      "status": "passed",
      "severity": "critical",
      "message": "Tous les faits observés ont une citation vérifiée",
      "related_refs": []
    },
    {
      "check_id": "content.generated_flagged",
      "category": "content",
      "method": "rule",
      "status": "warning",
      "severity": "medium",
      "message": "1 contenu généré en attente de validation",
      "related_refs": [
        "cnt_welcome"
      ]
    }
  ],
  "coverage_summary": {
    "sources": 2,
    "documents": 2,
    "facts": 18,
    "facts_observed": 16,
    "facts_inferred": 2,
    "facts_without_verified_quote": 0,
    "assets": 12,
    "assets_unknown_rights_used": 0,
    "generated_content_items": 1,
    "unprocessed_items": 11
  },
  "blocking_issues": [],
  "recommended_actions": [
    "Valider le texte d'accueil"
  ]
} satisfies QaReport
