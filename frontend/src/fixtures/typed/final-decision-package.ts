// FICHIER GÉNÉRÉ par scripts/sync-fixtures.mjs : ne pas éditer. Régénérer : npm run sync:fixtures
// Source : schemas/examples/valid/final-decision-package.json
import type { FinalDecisionPackage } from '../../types/generated'

export default {
  "schema_version": "2.0.0",
  "project_id": "prj_demo",
  "version": 1,
  "inputs": {
    "business_dna_ref": "business_dna:v1",
    "mobile_strategy_ref": "mobile_strategy:v1",
    "brand_design_ref": "brand_design:v1",
    "content_package_ref": "content_package:v1",
    "competitive_report_ref": null,
    "capability_registry_ref": "goodbarber_capabilities:v1"
  },
  "context_selection": {
    "facts_available": 18,
    "facts_sent": 18,
    "selection_rule": "all facts (< 300) ; sinon top-N par relevance puis family"
  },
  "selected_fact_refs": [
    "fact_name",
    "fact_stars",
    "fact_phone",
    "fact_family_rooms"
  ],
  "excluded_facts": [
    {
      "fact_ref": "fact_wifi_code",
      "reason": "sensitive",
      "note": "code wifi publié par erreur"
    }
  ],
  "unresolved_questions": [
    "Réservation en ligne propre ou plateforme tierce ?"
  ],
  "human_decisions_required": [
    {
      "topic": "Texte d'accueil généré",
      "reason": "Contenu generated_proposal",
      "related_refs": [
        "cnt_welcome"
      ],
      "blocking": false
    }
  ],
  "app_blueprint_ref": "app_blueprint:v1",
  "decision_summary": "App orientée réservation puis séjour ; 4 rubriques ; aucune actualité inventée."
} satisfies FinalDecisionPackage
