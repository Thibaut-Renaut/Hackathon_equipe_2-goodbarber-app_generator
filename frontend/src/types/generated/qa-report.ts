/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/qa-report.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ArtifactRef, ProjectId, RunId, Timestamp } from './common'

/**
 * Contrôles déterministes (règles) + contrôles sémantiques optionnels (LLM). Vérifie le blueprint ET l'état réel GoodBarber après synchronisation.
 */
export interface QaReport {
  schema_version: '2.0.0'
  project_id: ProjectId
  run_id: RunId
  created_at: Timestamp
  blueprint_ref?: ArtifactRef | null
  sync_plan_ref?: ArtifactRef | null
  overall_status: 'passed' | 'passed_with_warnings' | 'failed' | 'blocked'
  /**
   * Score calculé = part pondérée des checks passés (formule dans config/qa_rules.json). Jamais inventé.
   */
  readiness_score?: number | null
  checks: {
    check_id: string
    category:
      | 'schema'
      | 'provenance'
      | 'coverage'
      | 'content'
      | 'brand'
      | 'navigation'
      | 'asset_rights'
      | 'goodbarber_compatibility'
      | 'sync'
      | 'security'
      | 'preview'
      | 'open_data'
      | 'cost'
    method: 'rule' | 'llm_review' | 'remote_read' | 'human'
    status: 'passed' | 'warning' | 'failed' | 'not_run'
    severity: 'critical' | 'high' | 'medium' | 'low'
    message: string
    related_refs?: string[]
  }[]
  coverage_summary: {
    sources: number
    documents: number
    facts: number
    facts_observed?: number
    facts_inferred?: number
    facts_without_verified_quote?: number
    assets: number
    assets_unknown_rights_used?: number
    generated_content_items?: number
    unprocessed_items: number
  }
  blocking_issues: string[]
  recommended_actions: string[]
}
