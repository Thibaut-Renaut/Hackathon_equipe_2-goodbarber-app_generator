/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/source-document.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { AssetId, DocumentId, ProjectId, SourceId, Timestamp } from './common'

/**
 * Document brut collecté. Les contenus lourds sont sur disque (storage.*), SQLite ne garde que chemins, empreintes et métadonnées.
 */
export interface SourceDocument {
  schema_version: '2.0.0'
  document_id: DocumentId
  project_id: ProjectId
  source_id: SourceId
  url: string
  canonical_url?: string | null
  final_url?: string | null
  redirect_chain?: string[]
  document_type:
    | 'webpage'
    | 'pdf'
    | 'image'
    | 'video_metadata'
    | 'social_post'
    | 'directory_record'
    | 'open_data_record'
    | 'other'
  title?: string | null
  language?: string | null
  retrieved_at: Timestamp
  published_at?: string | null
  modified_at?: string | null
  http_status?: number | null
  content_type?: string | null
  content_hash?: string | null
  byte_size?: number | null
  storage: {
    raw_path: string
    html_path?: string | null
    markdown_path?: string | null
    text_path?: string | null
    /**
     * JSON-LD / microdata / Open Graph extraits mécaniquement.
     */
    structured_data_path?: string | null
    /**
     * Styles calculés par Playwright (charte graphique).
     */
    computed_styles_path?: string | null
    screenshot_paths?: string[]
    asset_ids?: AssetId[]
  }
  status: 'stored' | 'partial' | 'failed' | 'blocked'
  /**
   * Avancement dans le Coverage Ledger.
   */
  processing: {
    mechanical_extraction: 'pending' | 'done' | 'failed' | 'skipped'
    semantic_extraction: 'pending' | 'partial' | 'done' | 'failed' | 'skipped'
    sections_detected?: number | null
    chunks_created?: number | null
    chunks_processed?: number | null
    facts_extracted?: number | null
    skip_reason?: string | null
  }
  warnings?: string[]
}
