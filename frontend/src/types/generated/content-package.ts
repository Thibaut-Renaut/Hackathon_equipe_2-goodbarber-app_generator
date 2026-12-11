/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/content-package.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { Address, AssetId, ContentId, ContentOrigin, DocumentId, FactId, GeoPoint, Money, OpeningHoursSpec, ProjectId, SectionType } from './common'

/**
 * Contenus prêts à publier, STRUCTURÉS (dates d'événement, prix, adresse...) pour remplir les rubriques GoodBarber. existing/adapted ⇒ source obligatoire ; generated_proposal ⇒ toujours needs_review et marqué comme généré.
 */
export interface ContentPackage {
  schema_version: '2.0.0'
  project_id: ProjectId
  version: number
  items: {
    content_id: ContentId
    content_type:
      | 'page'
      | 'article'
      | 'service'
      | 'product'
      | 'menu_item'
      | 'room'
      | 'event'
      | 'location'
      | 'faq'
      | 'testimonial'
      | 'promotion'
      | 'contact'
      | 'opening_hours'
      | 'team_member'
      | 'gallery'
      | 'video'
      | 'external_link'
      | 'open_data_record'
      | 'other'
    origin_type: ContentOrigin
    title: string
    summary?: string | null
    body?: string | null
    body_format?: 'plain' | 'markdown' | 'html'
    language?: string | null
    category_ref?: string | null
    event?: {
      start: string
      end?: string | null
      all_day?: boolean
      location_content_ref?: ContentId | null
      registration_url?: string | null
    } | null
    offer?: {
      price?: Money | null
      price_label?: string | null
      availability?: string | null
      booking_url?: string | null
    } | null
    place?: {
      address?: Address | null
      geo?: GeoPoint | null
      opening_hours?: OpeningHoursSpec[]
    } | null
    contact_points?: {
      kind:
        | 'phone'
        | 'email'
        | 'website'
        | 'facebook'
        | 'instagram'
        | 'linkedin'
        | 'x'
        | 'tiktok'
        | 'youtube'
        | 'whatsapp'
        | 'other'
      value: string
      label?: string | null
    }[]
    links?: string[]
    source_document_refs: DocumentId[]
    fact_refs: FactId[]
    asset_refs?: AssetId[]
    published_at?: string | null
    valid_until?: string | null
    status: 'ready' | 'needs_review' | 'outdated' | 'rejected'
    /**
     * Mention affichable dans l'app ou le back-office pour signaler un contenu généré/adapté par IA.
     */
    generation_disclosure?: string | null
    editorial_notes?: string[]
  }[]
  categories: {
    category_id: string
    label: string
    content_refs?: ContentId[]
  }[]
  gaps: {
    description: string
    section_type?: SectionType | null
    proposed_action:
      'leave_section_out' | 'generated_proposal_for_review' | 'ask_user' | 'use_open_data' | 'targeted_search'
  }[]
}
