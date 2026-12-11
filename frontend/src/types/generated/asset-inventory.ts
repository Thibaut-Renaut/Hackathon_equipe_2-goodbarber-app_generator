/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/asset-inventory.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { AssetId, DocumentId, HexColor, ProjectId, ReuseStatus } from './common'

/**
 * Inventaire UNIQUE des médias (logos, photos, polices...). Le Brand Design et le contenu ne dupliquent pas les assets : ils les référencent par asset_id.
 */
export interface AssetInventory {
  schema_version: '2.0.0'
  project_id: ProjectId
  assets: {
    asset_id: AssetId
    source_document_id: DocumentId
    source_url: string
    local_path?: string | null
    download_status: 'downloaded' | 'referenced_only' | 'skipped' | 'failed'
    skip_reason?: string | null
    asset_type:
      | 'logo'
      | 'logo_variant'
      | 'favicon'
      | 'touch_icon'
      | 'photo'
      | 'product_image'
      | 'team_photo'
      | 'illustration'
      | 'icon'
      | 'background'
      | 'font'
      | 'video'
      | 'pdf'
      | 'other'
    /**
     * Où et comment l'asset a été trouvé (indices pour le typer sans vision).
     */
    detection_context?: {
      html_location?:
        | 'header'
        | 'nav'
        | 'hero'
        | 'main'
        | 'footer'
        | 'meta_og'
        | 'link_icon'
        | 'manifest'
        | 'css_background'
        | 'json_ld'
        | 'other'
      css_selector?: string | null
      alt?: string | null
      filename?: string | null
      linked_to_home?: boolean | null
    }
    detected_metadata: {
      mime_type?: string | null
      format?: string | null
      width?: number | null
      height?: number | null
      file_size?: number | null
      has_transparency?: boolean | null
      is_vector?: boolean | null
      dominant_colors?: HexColor[]
      content_hash?: string | null
      perceptual_hash?: string | null
    }
    semantic_labels?: {
      label: string
      method: 'html_context' | 'filename' | 'alt_text' | 'vision_inferred' | 'human_confirmed'
      confidence?: number | null
    }[]
    duplicate_group_id?: string | null
    quality_score?: number | null
    reuse_status: ReuseStatus
    attribution?: string | null
    license?: string | null
    recommended_usage?: (
      | 'app_icon'
      | 'splash'
      | 'header_logo'
      | 'hero'
      | 'section_cover'
      | 'content_illustration'
      | 'gallery'
      | 'none'
    )[]
  }[]
  coverage: {
    assets_detected: number
    assets_downloaded: number
    assets_skipped: number
    vision_calls?: number
    skip_reasons?: string[]
  }
}
