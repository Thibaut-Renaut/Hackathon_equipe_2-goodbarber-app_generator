/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/workflow-event.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ArtifactRef, RunId, Timestamp } from './common'

/**
 * Événement publié vers le Studio via SSE. seq est monotone par run (permet la reprise avec Last-Event-ID). Les événements sont aussi persistés : le mode replay les rejoue.
 */
export interface WorkflowEvent {
  schema_version: '2.0.0'
  run_id: RunId
  seq: number
  ts: Timestamp
  type:
    | 'run_started'
    | 'node_started'
    | 'node_completed'
    | 'node_failed'
    | 'source_discovered'
    | 'document_stored'
    | 'facts_extracted'
    | 'artifact_created'
    | 'decision_explained'
    | 'review_required'
    | 'review_resolved'
    | 'sync_operation'
    | 'preview_updated'
    | 'cost_update'
    | 'warning'
    | 'run_completed'
    | 'run_failed'
  node: string
  message: string
  artifact_ref?: ArtifactRef | null
  /**
   * Petite charge utile pour l'UI (compteurs, URL, id). Jamais de document complet ni de secret.
   */
  data?: {
    [k: string]: string | number | boolean | null | undefined
  }
}
