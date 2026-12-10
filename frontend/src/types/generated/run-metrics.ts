/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/run-metrics.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ProjectId, RunId, Timestamp } from './common'

/**
 * Livrable exigé par le sujet : estimation du temps et du coût de génération. Les coûts sont calculés à partir de config/pricing.json (prix saisis par l'équipe, avec date et source), jamais devinés.
 */
export interface RunMetrics {
  schema_version: '2.0.0'
  project_id: ProjectId
  run_id: RunId
  mode: 'live' | 'replay'
  limits_profile?: 'demo' | 'full'
  started_at: Timestamp
  finished_at?: string | null
  steps: {
    node: string
    status: 'completed' | 'failed' | 'skipped' | 'interrupted'
    started_at?: string | null
    duration_ms: number
    /**
     * Temps passé en attente de validation humaine (exclu du temps machine).
     */
    human_wait_ms?: number
    llm_calls: number
    input_tokens: number
    output_tokens: number
    cost_usd: number | null
    /**
     * Ex. {"firecrawl_scrape": 18, "tavily_search": 4, "goodbarber_write": 12}
     */
    provider_calls: {
      [k: string]: number | undefined
    }
  }[]
  totals: {
    duration_ms: number
    machine_duration_ms: number
    human_interventions?: number
    llm_calls: number
    input_tokens: number
    output_tokens: number
    cost_usd: number | null
    cost_breakdown?: {
      [k: string]: number | undefined
    }
  }
  /**
   * Version de config/pricing.json utilisée.
   */
  pricing_ref: string
}
