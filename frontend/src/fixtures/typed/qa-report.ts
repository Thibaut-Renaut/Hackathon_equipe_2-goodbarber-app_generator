// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/qa-report.json
import type { QaReport } from '../../types/generated'

export default {
  "schema_version": "2.1.0",
  "project_id": "prj_demo",
  "run_id": "run_demo1",
  "created_at": "2026-12-10T11:05:00Z",
  "blueprint_ref": "app_blueprint:v1",
  "sync_plan_ref": "goodbarber_sync_plan:v1",
  "overall_status": "passed_with_warnings",
  "readiness_score": 91.7,
  "axis_scores": [
    {
      "axis_id": "visual_identity",
      "label": "Identité visuelle",
      "score": 100,
      "checks_run": 1,
      "checks_passed": 1,
      "check_ids": [
        "brand.logo_present"
      ]
    },
    {
      "axis_id": "section_structure",
      "label": "Structure des rubriques",
      "score": 100,
      "checks_run": 1,
      "checks_passed": 1,
      "check_ids": [
        "content.no_empty_section"
      ]
    },
    {
      "axis_id": "content_quality",
      "label": "Qualité des contenus",
      "score": 50,
      "checks_run": 1,
      "checks_passed": 0,
      "check_ids": [
        "content.generated_share"
      ]
    },
    {
      "axis_id": "information_reliability",
      "label": "Fiabilité des informations",
      "score": 100,
      "checks_run": 1,
      "checks_passed": 1,
      "check_ids": [
        "prov.observed_have_verified_quote"
      ]
    },
    {
      "axis_id": "navigation",
      "label": "Navigation",
      "score": 100,
      "checks_run": 1,
      "checks_passed": 1,
      "check_ids": [
        "nav.items_point_to_existing_sections"
      ]
    }
  ],
  "checks": [
    {
      "check_id": "prov.observed_have_verified_quote",
      "category": "provenance",
      "method": "rule",
      "status": "passed",
      "severity": "critical",
      "message": "Tous les faits observés ont une citation vérifiée",
      "related_refs": []
    },
    {
      "check_id": "brand.logo_present",
      "category": "brand",
      "method": "rule",
      "status": "passed",
      "severity": "medium",
      "message": "Logo retenu dans la charte et utilisé par l'app",
      "related_refs": [
        "asset_logo"
      ]
    },
    {
      "check_id": "content.no_empty_section",
      "category": "structure",
      "method": "rule",
      "status": "passed",
      "severity": "high",
      "message": "Toutes les rubriques ont une source de contenu",
      "related_refs": []
    },
    {
      "check_id": "content.generated_share",
      "category": "content",
      "method": "rule",
      "status": "warning",
      "severity": "medium",
      "message": "1 contenu généré sur 3 utilisés, en attente de validation",
      "related_refs": [
        "cnt_welcome"
      ]
    },
    {
      "check_id": "nav.items_point_to_existing_sections",
      "category": "navigation",
      "method": "rule",
      "status": "passed",
      "severity": "critical",
      "message": "Navigation cohérente",
      "related_refs": []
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
