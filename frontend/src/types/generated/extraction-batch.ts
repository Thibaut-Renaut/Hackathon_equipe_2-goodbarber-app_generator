/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/extraction-batch.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ChunkId, ContradictionGroupId, DocumentId, ExtractionFamily, FactId, ProjectId } from './common'

/**
 * Trace d'extraction d'un chunk : quelles familles ont été vérifiées, combien de faits, combien de citations rejetées car introuvables dans le texte.
 */
export type ExtractionBatch = {
  schema_version: '2.0.0'
  project_id: ProjectId
  document_id: DocumentId
  chunk_id: ChunkId
  heading_path?: string[]
  char_range?: [] | [number] | [number, number] | null
  extraction_status: 'completed' | 'no_relevant_facts' | 'partial' | 'failed'
  fact_refs: FactId[]
  families_checked: ExtractionFamily[]
  families_with_findings: ExtractionFamily[]
  /**
   * Nombre de faits proposés par le LLM dont la citation n'a pas été retrouvée dans le chunk (rejetés).
   */
  quotes_rejected: number
  repair_attempts?: number
  unresolved_entities?: string[]
  contradiction_refs?: ContradictionGroupId[]
  llm_call?: {
    model?: string
    prompt_file?: string
    input_tokens?: number
    output_tokens?: number
    duration_ms?: number
  } | null
  warnings: string[]
  failure_reason?: string | null
}
