/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/competitive-intelligence.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { EvidenceSourceRef, FactId, ProjectId } from './common'

/**
 * OPTIONNEL (P2 / bonus). Les concurrents servent à identifier des opportunités, jamais à copier identité ou contenus.
 */
export interface CompetitiveIntelligence {
  schema_version: '2.0.0'
  project_id: ProjectId
  market_context: {
    observation: string
    fact_refs: FactId[]
  }[]
  entities: {
    entity_name: string
    relationship_type:
      'direct_competitor' | 'indirect_competitor' | 'complementary_actor' | 'inspiration' | 'uncertain'
    website?: string | null
    comparison_dimensions?: {
      dimension: string
      target_observation?: string | null
      other_observation?: string | null
      evidence_refs?: EvidenceSourceRef[]
    }[]
    /**
     * @minItems 1
     */
    evidence_refs: [EvidenceSourceRef, ...EvidenceSourceRef[]]
  }[]
  opportunities: {
    opportunity: string
    rationale: string
    evidence_refs?: EvidenceSourceRef[]
  }[]
  limitations: string[]
}
