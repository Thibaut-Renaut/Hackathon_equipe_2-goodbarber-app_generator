/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/business-dna.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { AudienceId, ContradictionGroupId, FactId, ProjectId } from './common'

/**
 * Profil de l'organisation en 12 modules fixes. Chaque valeur observée pointe vers au moins un fact_id. Les inférences portent leur raisonnement. Un module vide est explicitement marqué (not_found, not_accessible...).
 */
export interface BusinessDna {
  schema_version: '2.0.0'
  project_id: ProjectId
  version: number
  entity: {
    primary_name: string
    aliases?: string[]
    entity_resolution_status: 'confirmed' | 'probable' | 'ambiguous' | 'unresolved'
    organization_type:
      'business' | 'public_body' | 'association' | 'public_figure' | 'event' | 'tourism' | 'other' | 'unknown'
    sector_labels?: string[]
    one_line_summary?: string | null
    summary_fact_refs?: FactId[]
  }
  /**
   * Publics identifiés, référencés par la stratégie mobile (aud_*).
   */
  audiences: {
    audience_id: AudienceId
    label: string
    needs?: string[]
    origin: 'observed' | 'inferred'
    reason?: string | null
    fact_refs: FactId[]
  }[]
  modules: {
    identity: Module
    activity_and_offerings: Module
    locations_and_contact: Module
    audiences: Module
    positioning_and_value_proposition: Module
    brand_personality_and_voice: Module
    digital_presence: Module
    content_inventory: Module
    history_and_events: Module
    competitors_and_market: Module
    business_goals: Module
    operational_information: Module
  }
  coverage: {
    source_count: number
    document_count: number
    fact_count: number
    facts_used?: number
    /**
     * Complétude 0..1 par module, calculée par un service (champs attendus remplis / champs attendus).
     */
    module_completeness: {
      [k: string]: number | undefined
    }
  }
  contradictions: {
    group_id: ContradictionGroupId
    /**
     * @minItems 2
     */
    fact_refs: [FactId, FactId, ...FactId[]]
    description: string
    proposed_rule?: string | null
    resolution_status:
      'unresolved' | 'resolved_by_time' | 'resolved_by_source_priority' | 'human_resolved' | 'still_disputed'
    retained_fact_ref?: FactId | null
  }[]
  gaps: {
    module: string
    description: string
    recommended_action:
      'targeted_search' | 'crawl_more_pages' | 'ask_user' | 'open_data_lookup' | 'accept_gap'
    suggested_query?: string | null
  }[]
  questions_for_user: string[]
}
export interface Module {
  status: 'complete' | 'partial' | 'not_found' | 'not_accessible' | 'not_applicable' | 'unknown'
  observed: ObservedItem[]
  inferred: InferredItem[]
  contradiction_refs?: ContradictionGroupId[]
  notes?: string[]
}
export interface ObservedItem {
  field: string
  value: unknown
  /**
   * @minItems 1
   */
  fact_refs: [FactId, ...FactId[]]
  valid_from?: string | null
  valid_to?: string | null
  is_current?: boolean | null
}
export interface InferredItem {
  field: string
  value: unknown
  reason: string
  /**
   * @minItems 1
   */
  fact_refs: [FactId, ...FactId[]]
  /**
   * Indicatif seulement : jamais utilisé comme score de confiance officiel.
   */
  llm_self_confidence?: number | null
}
