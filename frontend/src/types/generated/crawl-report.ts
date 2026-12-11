/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/crawl-report.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { DocumentId, ProjectId, SourceId, Timestamp } from './common'

/**
 * Résultat de collecte pour une source. Les pages échouées, bloquées ou ignorées sont des résultats à part entière (Coverage Ledger).
 */
export interface CrawlReport {
  schema_version: '2.0.0'
  project_id: ProjectId
  source_id: SourceId
  started_at: Timestamp
  finished_at?: string | null
  crawler: 'firecrawl' | 'playwright' | 'crawl4ai' | 'httpx' | 'open_data_api' | 'cache_replay'
  pages: {
    url: string
    document_id?: DocumentId | null
    status: 'crawled' | 'partial' | 'failed' | 'blocked' | 'skipped' | 'cached'
    http_status?: number | null
    depth?: number
    priority_score?: number | null
    reason?: string | null
    duration_ms?: number | null
    warnings?: string[]
  }[]
  coverage: {
    discovered_urls: number
    attempted_urls: number
    stored_documents: number
    failed_urls: number
    blocked_urls: number
    unvisited_urls: number
    unvisited_reasons?: string[]
  }
  limits_hit: (
    | 'max_pages_per_domain'
    | 'max_total_pages'
    | 'max_depth'
    | 'timeout'
    | 'max_document_bytes'
    | 'provider_quota'
    | 'cost_budget'
  )[]
  overall_status: 'completed' | 'completed_with_warnings' | 'failed'
}
