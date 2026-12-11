/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/final-decision-package.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ArtifactRef, FactId, ProjectId } from './common'

/**
 * Ce que le Final App Architect a retenu, écarté et laissé ouvert. Il lit les JSON complets des étapes précédentes (sélection de contexte déterministe), jamais de simples résumés.
 */
export interface FinalDecisionPackage {
  schema_version: '2.0.0'
  project_id: ProjectId
  version: number
  inputs: {
    business_dna_ref: ArtifactRef
    mobile_strategy_ref: ArtifactRef
    brand_design_ref: ArtifactRef
    content_package_ref: ArtifactRef
    competitive_report_ref?: ArtifactRef | null
    capability_registry_ref?: ArtifactRef | null
  }
  /**
   * Trace de la sélection déterministe de contexte envoyée au LLM (pour la reproductibilité).
   */
  context_selection?: {
    facts_available?: number
    facts_sent?: number
    selection_rule?: string
  }
  selected_fact_refs: FactId[]
  excluded_facts: {
    fact_ref: FactId
    reason:
      | 'low_relevance'
      | 'outdated'
      | 'disputed'
      | 'duplicate'
      | 'sensitive'
      | 'not_mobile_relevant'
      | 'insufficient_evidence'
      | 'other'
    note?: string | null
  }[]
  unresolved_questions: string[]
  human_decisions_required: {
    topic: string
    reason: string
    related_refs?: string[]
    blocking?: boolean
  }[]
  app_blueprint_ref: ArtifactRef
  decision_summary: string
}
