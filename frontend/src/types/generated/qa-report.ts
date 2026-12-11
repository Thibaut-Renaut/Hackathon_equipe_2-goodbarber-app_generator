/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/qa-report.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ArtifactRef, ProjectId, RunId, Timestamp } from './common'

/**
 * Contrôles déterministes (règles) + contrôles sémantiques optionnels (LLM). Vérifie le blueprint ET l'état réel GoodBarber après synchronisation. v2.1.0 (ADR-076) : sous-scores par axe (axis_scores) et catégorie structure.
 */
export interface QaReport {
  schema_version: '2.1.0'
  project_id: ProjectId
  run_id: RunId
  created_at: Timestamp
  blueprint_ref?: ArtifactRef | null
  sync_plan_ref?: ArtifactRef | null
  overall_status: 'passed' | 'passed_with_warnings' | 'failed' | 'blocked'
  /**
   * Application Readiness Score : part pondérée des checks réussis parmi les checks exécutés (formule dans config/qa_rules.json). Jamais inventé ; null si aucun check exécuté.
   */
  readiness_score?: number | null
  /**
   * Sous-scores par axe (identité visuelle, structure des rubriques, qualité des contenus, fiabilité des informations, navigation), même formule que readiness_score restreinte aux checks de l'axe (config/qa_rules.json > axes).
   */
  axis_scores: {
    axis_id:
      'visual_identity' | 'section_structure' | 'content_quality' | 'information_reliability' | 'navigation'
    label: string
    score: number | null
    checks_run: number
    checks_passed: number
    check_ids: string[]
  }[]
  checks: {
    check_id: string
    category:
      | 'schema'
      | 'provenance'
      | 'coverage'
      | 'content'
      | 'structure'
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
