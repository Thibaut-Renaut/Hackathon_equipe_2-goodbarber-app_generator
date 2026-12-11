/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/mobile-strategy.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ArtifactRef, AudienceId, FactId, FeatureId, ObjectiveId, ProjectId, SectionType, SourceId } from './common'

/**
 * Pourquoi cette app et pour qui. Aucune fonctionnalité sans besoin utilisateur et sans preuve (fact_refs). Les types de rubriques candidates sont les SectionType internes.
 */
export interface MobileStrategy {
  schema_version: '2.0.0'
  project_id: ProjectId
  version: number
  business_dna_ref: ArtifactRef
  /**
   * Archétype d'usage mobile, sert à expliquer au jury pourquoi l'architecture diffère d'un cas à l'autre.
   */
  app_archetype?:
    | 'discovery_and_booking'
    | 'products_and_loyalty'
    | 'community_and_events'
    | 'information_and_services'
    | 'content_and_media'
    | 'personal_brand'
    | 'other'
  /**
   * @minItems 1
   */
  objectives: [
    {
      objective_id: ObjectiveId
      objective: string
      priority: 'critical' | 'high' | 'medium' | 'low'
      origin: 'observed' | 'inferred'
      audience_refs?: AudienceId[]
      evidence_refs: FactId[]
      success_indicator?: string | null
      rationale: string
    },
    ...{
      objective_id: ObjectiveId
      objective: string
      priority: 'critical' | 'high' | 'medium' | 'low'
      origin: 'observed' | 'inferred'
      audience_refs?: AudienceId[]
      evidence_refs: FactId[]
      success_indicator?: string | null
      rationale: string
    }[]
  ]
  audience_journeys: {
    audience_ref: AudienceId
    scenario?: string | null
    /**
     * @minItems 1
     */
    steps: [
      {
        step: string
        user_need: string
        section_type_candidates: SectionType[]
      },
      ...{
        step: string
        user_need: string
        section_type_candidates: SectionType[]
      }[]
    ]
  }[]
  feature_recommendations: {
    feature_id: FeatureId
    feature: string
    user_need: string
    business_value?: string | null
    objective_refs?: ObjectiveId[]
    audience_refs?: AudienceId[]
    priority: 'critical' | 'high' | 'medium' | 'low'
    effort: 'low' | 'medium' | 'high' | 'unknown'
    content_available?: 'yes' | 'partial' | 'no'
    risk?: string | null
    evidence_refs: FactId[]
    /**
     * @minItems 1
     */
    section_type_candidates: [SectionType, ...SectionType[]]
    uses_open_data?: boolean
  }[]
  open_data_opportunities?: {
    source_ref: SourceId
    use_case: string
    feature_ref?: FeatureId | null
  }[]
  open_questions: string[]
}
