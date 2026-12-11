/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/goodbarber-capabilities.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { CapabilityId, SectionType, Timestamp } from './common'

/**
 * Catalogue des capacités GoodBarber RÉELLEMENT observées (liste d'outils MCP / endpoints API documentés), produit par le spike P01. tool_name et input_schema sont copiés depuis le catalogue réel, jamais devinés. input_schema est volontairement libre : c'est le JSON Schema fourni par l'outil lui-même.
 */
export interface GoodbarberCapabilities {
  schema_version: '2.0.0'
  version: number
  observed_at: Timestamp
  environment: {
    access_method: 'mcp' | 'api' | 'mcp_and_api'
    mcp_server?: string | null
    api_base_url?: string | null
    app_ref?: string | null
    template_description?: string | null
    /**
     * Chemin du dump brut du catalogue (tools/list MCP ou doc API) conservé comme preuve.
     */
    raw_catalog_path: string
    documentation_refs?: string[]
  }
  capabilities: {
    capability_id: CapabilityId
    tool_name: string
    source: 'api' | 'mcp'
    description: string
    input_schema?: {}
    operation_type: 'read' | 'create' | 'update' | 'delete' | 'publish' | 'other'
    /**
     * Objet GoodBarber concerné, en texte libre tel que nommé par GoodBarber (ex. section, article, design setting...).
     */
    target_object: string
    side_effects?: string[]
    required_permissions?: string[]
    idempotency_strategy?: 'natural_key_lookup' | 'read_before_write' | 'remote_upsert' | 'none_known'
    constraints?: string[]
    verification_status: 'schema_inspected' | 'tested_sandbox' | 'tested_live' | 'failed_test' | 'unverified'
    test_evidence_path?: string | null
    last_tested_at?: string | null
    /**
     * false pour delete/publish et tout ce qui n'a pas été testé : le SyncService refuse de l'appeler.
     */
    allowed_in_sync?: boolean
  }[]
  /**
   * Pour chaque SectionType interne : comment GoodBarber permet (ou non) de le réaliser. Rempli à la main ou semi-automatiquement après le spike, puis utilisé par l'architecte et le mapper.
   */
  section_type_support: {
    section_type: SectionType
    support: 'direct' | 'approximate' | 'manual_required' | 'unsupported' | 'unknown'
    capability_refs?: CapabilityId[]
    goodbarber_component_name?: string | null
    notes: string
  }[]
  /**
   * Quels rôles du mobile_theme peuvent être appliqués automatiquement.
   */
  theme_support?: {
    theme_role: string
    support: 'direct' | 'approximate' | 'manual_required' | 'unsupported' | 'unknown'
    capability_refs?: CapabilityId[]
    notes?: string | null
  }[]
  manual_constraints: {
    task: string
    reason: string
    instructions?: string | null
    estimated_minutes?: number | null
  }[]
}
