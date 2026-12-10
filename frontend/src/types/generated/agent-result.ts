/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/agent-result.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ArtifactRef, ProjectId, RunId, Timestamp } from './common'

/**
 * Enveloppe commune de sortie d'un nœud. data est validé contre le schéma correspondant à output_type (discrimination stricte). output_type = none : nœud sans artefact canonique (ex. crawl_plan, consolidation), data et artifact_ref sont alors null (v2.1.0, ADR-043).
 */
export type AgentResult = {
  schema_version: '2.1.0'
  project_id: ProjectId
  run_id: RunId
  node_id: string
  output_type:
    | 'project_intake'
    | 'source_registry'
    | 'crawl_report'
    | 'asset_inventory'
    | 'extraction_batch'
    | 'business_dna'
    | 'competitive_intelligence'
    | 'mobile_strategy'
    | 'brand_design'
    | 'content_package'
    | 'final_decision_package'
    | 'app_blueprint'
    | 'goodbarber_capabilities'
    | 'goodbarber_sync_plan'
    | 'validation_decision'
    | 'qa_report'
    | 'run_metrics'
    | 'none'
  artifact_ref: ArtifactRef | null
  status: 'completed' | 'completed_with_warnings' | 'failed' | 'needs_human_input'
  created_at: Timestamp
  data: {} | null
  warnings: string[]
  errors: {
    code:
      | 'timeout'
      | 'rate_limited'
      | 'quota_exceeded'
      | 'auth_error'
      | 'provider_error'
      | 'invalid_llm_output'
      | 'schema_validation'
      | 'policy_denied'
      | 'budget_exceeded'
      | 'blocked_by_site'
      | 'ssrf_blocked'
      | 'not_found'
      | 'ambiguous_remote_state'
      | 'internal'
    message: string
    retryable: boolean
    provider?: string | null
  }[]
  metrics: {
    duration_ms: number
    llm_calls: number
    input_tokens: number
    output_tokens: number
    cost_usd?: number | null
  }
}
