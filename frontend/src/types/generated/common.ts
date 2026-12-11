/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/common.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

export type ProjectId = string

export type RunId = string

export type SourceId = string

export type DocumentId = string

export type ChunkId = string

export type FactId = string

export type ContradictionGroupId = string

export type AssetId = string

export type ContentId = string

export type AudienceId = string

export type ObjectiveId = string

export type FeatureId = string

export type SectionId = string

export type CapabilityId = string

export type SyncOperationId = string

export type ValidationDecisionId = string

/**
 * Référence versionnée vers un artefact persisté : <type>:v<version>, ex. business_dna:v3.
 */
export type ArtifactRef = string

/**
 * Référence vers ce qui prouve une observation visuelle ou documentaire : document, asset ou fait.
 */
export type EvidenceSourceRef = string

export type Timestamp = string

/**
 * Nature épistémique d'une information. observed = lu dans une source ; inferred = déduit par raisonnement ; user_provided = saisi par l'utilisateur ; generated_proposal = contenu nouveau à valider.
 */
export type Origin = 'observed' | 'inferred' | 'user_provided' | 'generated_proposal'

/**
 * Origine d'un contenu publié dans l'app. existing = repris tel quel ; adapted = reformulé à partir de sources ; generated_proposal = nouveau, à valider.
 */
export type ContentOrigin = 'existing' | 'adapted' | 'generated_proposal'

export type ReuseStatus =
  | 'licensed'
  | 'open_license'
  | 'permission_confirmed'
  | 'owned_by_entity_presumed'
  | 'unknown'
  | 'restricted'
  | 'not_reusable'

/**
 * Comment une valeur visuelle a été obtenue. Ne jamais présenter une inférence vision comme une valeur mesurée.
 */
export type ObservationType =
  | 'css_declared'
  | 'browser_computed'
  | 'image_sampled'
  | 'vision_inferred'
  | 'human_confirmed'
  | 'generated_proposal'

export type HexColor = string

export interface EvidenceRef {
  document_id: DocumentId
  source_id: SourceId
  chunk_id?: ChunkId | null
  quote: string
  start_offset?: number | null
  end_offset?: number | null
  heading_path?: string[]
  /**
   * true si un service déterministe a retrouvé la citation exacte dans le document (anti-hallucination).
   */
  quote_verified?: boolean
}

export interface Provenance {
  source_id: SourceId
  document_id: DocumentId
  extraction_method:
    | 'html'
    | 'json_ld'
    | 'microdata'
    | 'opengraph'
    | 'css'
    | 'browser_computed'
    | 'ocr'
    | 'vision'
    | 'llm'
    | 'open_data_api'
    | 'manual'
    | 'api'
    | 'other'
  collected_at: Timestamp
  published_at?: string | null
  canonical_url?: string | null
  /**
   * Fichier et version du prompt runtime ayant produit l'extraction, ex. agent_prompts/fact_extractor.md@1.0.0.
   */
  agent_prompt_version?: string | null
}

/**
 * Score heuristique calculé par le service ConfidenceEvaluator (jamais le score auto-déclaré d'un LLM). Les facteurs sont conservés pour l'explicabilité.
 */
export interface Confidence {
  score: number
  factors: {
    factor:
      | 'source_officiality'
      | 'evidence_quality'
      | 'quote_verified'
      | 'corroboration'
      | 'freshness'
      | 'temporal_consistency'
      | 'open_data_match'
      | 'human_validation'
      | 'extraction_method'
    value: number
    note?: string | null
  }[]
  calibration_note?: string | null
}

export interface Money {
  amount: number
  currency: string
  conditions?: string | null
}

export interface Address {
  street?: string | null
  postal_code?: string | null
  city?: string | null
  region?: string | null
  country?: string | null
  formatted?: string | null
}

export interface GeoPoint {
  lat: number
  lon: number
}

export interface OpeningHoursSpec {
  /**
   * @minItems 1
   */
  days: [
    'mo' | 'tu' | 'we' | 'th' | 'fr' | 'sa' | 'su' | 'ph',
    ...('mo' | 'tu' | 'we' | 'th' | 'fr' | 'sa' | 'su' | 'ph')[]
  ]
  opens: string
  closes: string
  valid_from?: string | null
  valid_to?: string | null
  note?: string | null
}

/**
 * Type de rubrique INTERNE, indépendant de GoodBarber. Le mapping vers les composants GoodBarber réels est fait par le GoodBarberMapper à partir du Capability Registry (jamais ici).
 */
export type SectionType =
  | 'home'
  | 'about'
  | 'news'
  | 'events'
  | 'products'
  | 'services'
  | 'menu'
  | 'rooms_accommodation'
  | 'gallery'
  | 'videos'
  | 'map_locations'
  | 'contact'
  | 'opening_hours'
  | 'team'
  | 'testimonials'
  | 'faq'
  | 'booking'
  | 'external_link'
  | 'social_links'
  | 'open_data_discovery'
  | 'form'
  | 'custom_page'
  | 'other'

export type ExtractionFamily =
  | 'identity'
  | 'contact'
  | 'activity'
  | 'offerings'
  | 'pricing'
  | 'locations'
  | 'opening_hours'
  | 'audiences'
  | 'positioning'
  | 'tone_of_voice'
  | 'content'
  | 'news'
  | 'events'
  | 'reviews_testimonials'
  | 'partners'
  | 'competitors'
  | 'history'
  | 'operations'
  | 'policies_faq'
  | 'accessibility'
  | 'languages'
  | 'digital_presence'
  | 'brand_visual'
  | 'media'
  | 'digital_features'
  | 'legal'
  | 'other'
