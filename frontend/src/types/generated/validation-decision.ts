/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/validation-decision.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ProjectId, Timestamp, ValidationDecisionId } from './common'

/**
 * Décision humaine OU automatique (mode auto, par règle de seuil) sur un artefact. Les corrections sont des patchs JSON (RFC 6902) appliqués à une nouvelle version, jamais en place.
 */
export type ValidationDecision = {
  schema_version: '2.0.0'
  decision_id: ValidationDecisionId
  project_id: ProjectId
  target_type:
    | 'business_dna'
    | 'brand_design'
    | 'content_item'
    | 'fact'
    | 'contradiction_group'
    | 'app_blueprint'
    | 'goodbarber_sync_plan'
  /**
   * ArtifactRef (ex. app_blueprint:v2) ou ID d'élément (fact_*, cnt_*, ctr_*).
   */
  target_ref: string
  decision: 'approved' | 'rejected' | 'needs_changes' | 'deferred'
  decided_by: {
    kind: 'human' | 'auto_policy'
    reviewer?: string | null
    /**
     * Règle de config/review_policy.json ayant décidé (mode auto).
     */
    policy_rule?: string | null
  }
  created_at: Timestamp
  comments?: string[]
  patches?: {
    op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test'
    path: string
    from?: string
    value?: unknown
  }[]
  resulting_version?: number | null
  /**
   * Nœud LangGraph vers lequel reprendre.
   */
  resume_node?: string | null
}
