/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/brand-design.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { AssetId, EvidenceSourceRef, HexColor, ObservationType, ProjectId } from './common'

/**
 * Charte observée (tokens sourcés, logos référencés dans l'AssetInventory) + thème mobile dérivé. Toute valeur indique comment elle a été obtenue (observation_type). Le thème mobile utilise des rôles INTERNES ; le mapping vers les réglages GoodBarber réels se fait dans le Sync Plan.
 */
export interface BrandDesign {
  schema_version: '2.0.0'
  project_id: ProjectId
  version: number
  logos: {
    status: 'found' | 'found_low_quality' | 'not_found' | 'generated_proposal'
    primary_logo_ref: AssetId | null
    variant_refs?: AssetId[]
    favicon_ref?: AssetId | null
    app_icon_candidate_ref?: AssetId | null
    selection_reason?: string | null
  }
  design_tokens: {
    colors: {
      token: string
      value: HexColor
      role?:
        | 'primary'
        | 'secondary'
        | 'accent'
        | 'background'
        | 'surface'
        | 'text'
        | 'text_muted'
        | 'link'
        | 'button_bg'
        | 'button_text'
        | 'header_bg'
        | 'header_text'
        | 'footer_bg'
        | 'border'
        | 'unknown'
      observation_type: ObservationType
      /**
       * Éléments mesurés, ex. 'header', 'button.primary', 'h1'.
       */
      observed_on?: string[]
      occurrences?: number | null
      /**
       * @minItems 1
       */
      source_refs: [EvidenceSourceRef, ...EvidenceSourceRef[]]
    }[]
    typography: {
      role: 'heading' | 'body' | 'button' | 'navigation' | 'accent' | 'unknown'
      font_family: string
      fallbacks?: string[]
      font_source?: 'google_fonts' | 'adobe_fonts' | 'self_hosted' | 'system' | 'unknown'
      font_asset_ref?: AssetId | null
      weight?: string | null
      size?: string | null
      line_height?: string | null
      letter_spacing?: string | null
      text_transform?: string | null
      observation_type: ObservationType
      /**
       * @minItems 1
       */
      source_refs: [EvidenceSourceRef, ...EvidenceSourceRef[]]
    }[]
    spacing?: SimpleToken[]
    radii?: SimpleToken[]
    shadows?: SimpleToken[]
    breakpoints?: SimpleToken[]
  }
  /**
   * Thème proposé pour l'app, dérivé de la charte. origin = observed si la valeur est reprise telle quelle d'un token observé.
   */
  mobile_theme: {
    colors: {
      primary: ThemeColor
      secondary?: ThemeColor
      accent?: ThemeColor
      background: ThemeColor
      surface?: ThemeColor
      text: ThemeColor
      text_on_primary?: ThemeColor
      navbar_bg?: ThemeColor
      navbar_text?: ThemeColor
    }
    fonts: {
      heading: ThemeFont
      body: ThemeFont
    }
    corner_style?: 'square' | 'slightly_rounded' | 'rounded' | 'pill' | 'unknown'
    photo_style?: string | null
    /**
     * @maxItems 8
     */
    style_keywords:
      | []
      | [string]
      | [string, string]
      | [string, string, string]
      | [string, string, string, string]
      | [string, string, string, string, string]
      | [string, string, string, string, string, string]
      | [string, string, string, string, string, string, string]
      | [string, string, string, string, string, string, string, string]
    contrast_checks?: {
      foreground: string
      background: string
      ratio: number
      passes_aa: boolean
    }[]
  }
  visual_observations: {
    observation: string
    observation_type: ObservationType
    /**
     * @minItems 1
     */
    evidence_refs: [EvidenceSourceRef, ...EvidenceSourceRef[]]
  }[]
  proposals: {
    proposal: string
    rationale: string
    based_on_refs?: EvidenceSourceRef[]
  }[]
  coverage: {
    pages_sampled: number
    logos_found: number
    images_found?: number
    elements_measured?: number
    screenshots_examined: number
    vision_calls?: number
    missing_items: string[]
  }
}
export interface SimpleToken {
  token: string
  value: string
  observation_type: ObservationType
  /**
   * @minItems 1
   */
  source_refs: [EvidenceSourceRef, ...EvidenceSourceRef[]]
}
export interface ThemeColor {
  value: HexColor
  origin: 'observed' | 'adapted' | 'generated_proposal'
  based_on_token?: string | null
  reason?: string | null
}
export interface ThemeFont {
  family: string
  origin: 'observed' | 'adapted' | 'generated_proposal'
  fallback?: string | null
  reason?: string | null
}
