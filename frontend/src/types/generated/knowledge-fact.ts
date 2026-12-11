/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/knowledge-fact.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { Confidence, ContradictionGroupId, EvidenceRef, ExtractionFamily, FactId, Origin, ProjectId, Provenance, Timestamp } from './common'

/**
 * Fait atomique. Les champs d'identité, de provenance et de confiance sont remplis par des services déterministes, jamais par le LLM (voir schemas/llm/llm-fact-extraction.schema.json). Règles : observed ⇒ preuve + provenance ; inferred ⇒ raisonnement + faits de base ; user_provided ⇒ champ d'intake ; generated_proposal ⇒ jamais vérifié.
 */
export type KnowledgeFact = {
  schema_version: '2.0.0'
  fact_id: FactId
  project_id: ProjectId
  created_at: Timestamp
  subject: {
    entity_id: string
    label: string
    entity_type?:
      'target_entity' | 'location' | 'offering' | 'person' | 'event' | 'partner' | 'competitor' | 'other'
  }
  family: ExtractionFamily
  /**
   * Prédicat en snake_case, ex. phone, opening_hours, offers_service, founded_in, star_rating.
   */
  predicate: string
  value: string | number | boolean | unknown[] | {} | null
  value_type:
    | 'text'
    | 'number'
    | 'integer'
    | 'boolean'
    | 'date'
    | 'datetime'
    | 'url'
    | 'email'
    | 'phone'
    | 'address'
    | 'geo'
    | 'money'
    | 'opening_hours'
    | 'list'
    | 'object'
    | 'unknown'
  /**
   * Valeur normalisée par un service déterministe (E.164 pour téléphone, Money, Address, GeoPoint, OpeningHoursSpec...).
   */
  normalized_value?: string | number | boolean | unknown[] | {} | null
  unit?: string | null
  language?: string | null
  fact_kind: Origin
  verification_status: 'unverified' | 'corroborated' | 'human_verified' | 'disputed' | 'outdated' | 'rejected'
  valid_from?: string | null
  valid_to?: string | null
  evidence: EvidenceRef[]
  provenance: Provenance[]
  inference?: {
    reason: string
    /**
     * @minItems 1
     */
    based_on_fact_refs: [FactId, ...FactId[]]
  } | null
  user_input?: {
    intake_field: string
    provided_at?: string | null
  } | null
  /**
   * Calculé par ConfidenceEvaluator, absent tant que le fait n'a pas été évalué.
   */
  confidence?: Confidence | null
  /**
   * Attribuée APRÈS l'extraction (consolidation / agents aval), jamais par l'extracteur. null = pas encore évaluée.
   */
  relevance?: {
    score: number
    labels: (
      | 'identity'
      | 'audience'
      | 'mobile_goal'
      | 'content'
      | 'brand'
      | 'operational'
      | 'low_priority'
      | 'sensitive'
      | 'outdated'
    )[]
    reason?: string | null
    assessed_by?: string | null
  } | null
  contradiction_group_id?: ContradictionGroupId | null
  duplicate_of?: FactId | null
  corroborated_by?: FactId[]
  sensitivity?: 'public' | 'personal_data' | 'sensitive' | 'unknown'
  notes?: string[]
}
