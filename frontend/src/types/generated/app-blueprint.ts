/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/app-blueprint.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ArtifactRef, AssetId, AudienceId, ContentId, ContentOrigin, FactId, FeatureId, HexColor, ObjectiveId, ProjectId, SectionId, SectionType, SourceId } from './common'

/**
 * Source de vérité produit, INDÉPENDANTE de GoodBarber : aucune référence à un outil ou endpoint GoodBarber ici. Le mapping vers les capacités réelles est dans goodbarber-sync-plan. Toute modification crée une nouvelle version.
 */
export interface AppBlueprint {
  schema_version: '2.1.0'
  project_id: ProjectId
  version: number
  parent_version?: number | null
  status: 'draft' | 'in_review' | 'approved' | 'superseded'
  /**
   * Artefacts versionnés utilisés pour produire ce blueprint.
   */
  inputs: {
    business_dna_ref: ArtifactRef
    mobile_strategy_ref: ArtifactRef
    brand_design_ref: ArtifactRef
    content_package_ref: ArtifactRef
    /**
     * Si présent, le Final App Architect a pu tenir compte des capacités GoodBarber réelles pour choisir les section_type.
     */
    capability_registry_ref?: ArtifactRef | null
  }
  app_identity: {
    name: string
    short_description: string
    language: string
    icon_asset_ref?: AssetId | null
    logo_asset_ref?: AssetId | null
    fact_refs?: FactId[]
  }
  strategy: {
    archetype: string
    /**
     * @minItems 1
     */
    objective_refs: [ObjectiveId, ...ObjectiveId[]]
    audience_refs: AudienceId[]
    feature_refs?: FeatureId[]
    /**
     * 1 à 3 phrases expliquant pourquoi cette architecture pour cette organisation (affichée dans le Studio).
     */
    pitch?: string | null
  }
  /**
   * Copie figée du mobile_theme retenu (pour que le blueprint soit autoportant), avec référence à sa source.
   */
  theme: {
    brand_design_ref: ArtifactRef
    colors: {
      [k: string]: HexColor | undefined
    }
    fonts: {
      heading: string
      body: string
    }
    corner_style?: string | null
  }
  /**
   * Choix de design de l'app (vocabulaire neutre, jamais de nom GoodBarber) : transitions, animations, formes, densité, header, carte, bloc vedette de l'accueil. Traduits en réglages par le SyncPlanner (ADR-077).
   */
  design?: {
    /**
     * Ouverture d'une page : glissement horizontal ou recouvrement
     */
    page_transition: 'slide' | 'cover'
    /**
     * Apparition animée des éléments
     */
    appear_animation: boolean
    haptic_feedback: boolean
    density: 'compact' | 'standard' | 'spacious'
    button_shape: 'sharp' | 'rounded' | 'round'
    thumbnail_shape: 'sharp' | 'rounded' | 'round'
    image_hover: 'none' | 'zoom' | 'dezoom' | 'fade'
    header_size: 'small' | 'medium' | 'big'
    header_on_scroll: 'static' | 'hide' | 'shrink'
    title_alignment: 'left' | 'center'
    /**
     * Forme d'épingle de carte (1 à 5)
     */
    map_pin_style: number
    /**
     * Bloc vedette de l'accueil = première rubrique de home.highlight_section_refs
     */
    home_hero: {
      style: 'carousel' | 'cards' | 'list'
      autoplay_seconds: number | null
      fullscreen: boolean
      image_effect: 'none' | 'fade' | 'gradient'
    } | null
    rationale: string
  } | null
  navigation: {
    pattern: 'tab_bar' | 'side_menu' | 'grid_home' | 'tab_bar_with_more' | 'unknown'
    /**
     * @minItems 1
     */
    items: [
      {
        label: string
        section_ref: SectionId
        order: number
        icon_keyword?: string | null
      },
      ...{
        label: string
        section_ref: SectionId
        order: number
        icon_keyword?: string | null
      }[]
    ]
  }
  home: {
    hero_asset_ref: AssetId | null
    headline: string
    headline_origin?: ContentOrigin
    subheadline?: string | null
    highlight_section_refs: SectionId[]
    primary_cta?: {
      label: string
      /**
       * sec_* ou URL
       */
      target: string
    } | null
  }
  /**
   * @minItems 1
   */
  sections: [
    {
      section_id: SectionId
      section_type: SectionType
      title: string
      purpose: string
      layout_hint?:
        | 'list'
        | 'cards'
        | 'grid'
        | 'carousel'
        | 'map'
        | 'calendar'
        | 'detail_page'
        | 'form'
        | 'webview'
        | 'unknown'
      data_source: {
        kind: 'static_content' | 'content_items' | 'open_data' | 'external_url' | 'rss_feed' | 'form' | 'none'
        url?: string | null
        open_data_source_ref?: SourceId | null
      }
      content_refs: ContentId[]
      asset_refs?: AssetId[]
      feature_refs?: FeatureId[]
      fact_refs?: FactId[]
      priority: number
      rationale: string
      contains_generated_content?: boolean
      /**
       * Alternatives acceptables si le type n'est pas supporté par GoodBarber.
       */
      fallback_section_types?: SectionType[]
      /**
       * Fiche d'un élément : classique ou visuelle (grande image)
       */
      detail_style?: 'classic' | 'visual' | null
    } & {
      section_id: SectionId
      section_type: SectionType
      title: string
      purpose: string
      layout_hint?:
        | 'list'
        | 'cards'
        | 'grid'
        | 'carousel'
        | 'map'
        | 'calendar'
        | 'detail_page'
        | 'form'
        | 'webview'
        | 'unknown'
      data_source: {
        kind: 'static_content' | 'content_items' | 'open_data' | 'external_url' | 'rss_feed' | 'form' | 'none'
        url?: string | null
        open_data_source_ref?: SourceId | null
      }
      content_refs: ContentId[]
      asset_refs?: AssetId[]
      feature_refs?: FeatureId[]
      fact_refs?: FactId[]
      priority: number
      rationale: string
      contains_generated_content?: boolean
      /**
       * Alternatives acceptables si le type n'est pas supporté par GoodBarber.
       */
      fallback_section_types?: SectionType[]
      /**
       * Fiche d'un élément : classique ou visuelle (grande image)
       */
      detail_style?: 'classic' | 'visual' | null
    },
    ...({
      section_id: SectionId
      section_type: SectionType
      title: string
      purpose: string
      layout_hint?:
        | 'list'
        | 'cards'
        | 'grid'
        | 'carousel'
        | 'map'
        | 'calendar'
        | 'detail_page'
        | 'form'
        | 'webview'
        | 'unknown'
      data_source: {
        kind: 'static_content' | 'content_items' | 'open_data' | 'external_url' | 'rss_feed' | 'form' | 'none'
        url?: string | null
        open_data_source_ref?: SourceId | null
      }
      content_refs: ContentId[]
      asset_refs?: AssetId[]
      feature_refs?: FeatureId[]
      fact_refs?: FactId[]
      priority: number
      rationale: string
      contains_generated_content?: boolean
      /**
       * Alternatives acceptables si le type n'est pas supporté par GoodBarber.
       */
      fallback_section_types?: SectionType[]
      /**
       * Fiche d'un élément : classique ou visuelle (grande image)
       */
      detail_style?: 'classic' | 'visual' | null
    } & {
      section_id: SectionId
      section_type: SectionType
      title: string
      purpose: string
      layout_hint?:
        | 'list'
        | 'cards'
        | 'grid'
        | 'carousel'
        | 'map'
        | 'calendar'
        | 'detail_page'
        | 'form'
        | 'webview'
        | 'unknown'
      data_source: {
        kind: 'static_content' | 'content_items' | 'open_data' | 'external_url' | 'rss_feed' | 'form' | 'none'
        url?: string | null
        open_data_source_ref?: SourceId | null
      }
      content_refs: ContentId[]
      asset_refs?: AssetId[]
      feature_refs?: FeatureId[]
      fact_refs?: FactId[]
      priority: number
      rationale: string
      contains_generated_content?: boolean
      /**
       * Alternatives acceptables si le type n'est pas supporté par GoodBarber.
       */
      fallback_section_types?: SectionType[]
      /**
       * Fiche d'un élément : classique ou visuelle (grande image)
       */
      detail_style?: 'classic' | 'visual' | null
    })[]
  ]
  selection?: {
    final_decision_ref?: ArtifactRef | null
  }
  /**
   * @minItems 1
   */
  decision_log: [
    {
      decision: string
      rationale: string
      fact_refs?: FactId[]
      alternatives_considered?: string[]
      decided_by?: 'agent' | 'human' | 'rule'
    },
    ...{
      decision: string
      rationale: string
      fact_refs?: FactId[]
      alternatives_considered?: string[]
      decided_by?: 'agent' | 'human' | 'rule'
    }[]
  ]
}
