/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/source-registry.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ProjectId, SourceId } from './common'

/**
 * Sources candidates et qualifiées. Les résultats de recherche sont des candidats, pas des faits. Les sources rejetées restent listées avec leur motif.
 */
export interface SourceRegistry {
  schema_version: '2.0.0'
  project_id: ProjectId
  entity_resolution: {
    status: 'confirmed' | 'probable' | 'ambiguous' | 'unresolved'
    primary_name: string
    aliases?: string[]
    homonyms?: {
      label: string
      url?: string | null
      reason: string
    }[]
  }
  sources: {
    source_id: SourceId
    url: string
    alternate_urls?: string[]
    canonical_url?: string | null
    domain: string
    display_name?: string | null
    source_type:
      | 'official_website'
      | 'social_profile'
      | 'directory'
      | 'press'
      | 'review_platform'
      | 'marketplace'
      | 'booking_platform'
      | 'open_data'
      | 'public_registry'
      | 'partner'
      | 'other'
    discovery_method:
      | 'user_input'
      | 'tavily'
      | 'exa'
      | 'firecrawl_search'
      | 'link_from_official_site'
      | 'open_data_portal'
      | 'manual'
      | 'other'
    discovery_query?: string | null
    officiality?: 'confirmed_official' | 'likely_official' | 'third_party' | 'unknown'
    /**
     * Pourquoi la source est jugée officielle (ex. lien depuis le site officiel). Jamais sur le seul nom.
     */
    officiality_evidence?: string | null
    status:
      | 'discovered'
      | 'qualified'
      | 'queued'
      | 'crawled'
      | 'partially_crawled'
      | 'failed'
      | 'blocked'
      | 'rejected'
    relevance: number
    relevance_reason: string
    entity_match_confidence?: number
    crawl_priority?: number | null
    access_limitations?: (
      | 'robots_disallow'
      | 'login_required'
      | 'paywall'
      | 'captcha'
      | 'js_heavy'
      | 'rate_limited'
      | 'terms_restrict'
      | 'none_observed'
    )[]
    /**
     * Renseigné si source_type = open_data.
     */
    open_data?: {
      portal: string
      dataset_id: string
      dataset_title?: string | null
      license: string | null
      api_url?: string | null
      match_query?: string | null
    } | null
    last_seen_at?: string | null
    notes?: string[]
  }[]
  coverage: {
    discovered: number
    qualified: number
    rejected: number
    crawled: number
    failed: number
    blocked: number
    queries_run: number
    source_types_missing?: string[]
    next_suggested_queries?: string[]
  }
}
