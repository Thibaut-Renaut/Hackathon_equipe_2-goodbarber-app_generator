/* eslint-disable */
// FICHIER GÉNÉRÉ par scripts/gen-types.mjs depuis schemas/goodbarber-sync-plan.schema.json : ne pas éditer.
// Régénérer : npm run gen:types

import type { ArtifactRef, CapabilityId, ProjectId, SyncOperationId, ValidationDecisionId } from './common'

/**
 * Mapping blueprint → capacités GoodBarber réelles + liste ordonnée d'opérations (dry-run, diff, approbation, exécution, vérification). Seul artefact contenant des noms d'outils GoodBarber.
 */
export type GoodbarberSyncPlan = {
  schema_version: '2.1.0'
  project_id: ProjectId
  version: number
  blueprint_ref: ArtifactRef
  capability_registry_ref: ArtifactRef
  status:
    | 'draft'
    | 'dry_run_ok'
    | 'dry_run_failed'
    | 'awaiting_approval'
    | 'approved'
    | 'executing'
    | 'partially_synced'
    | 'synced'
    | 'verified'
    | 'failed'
    | 'aborted_ambiguous_state'
  /**
   * Lecture de l'état distant avant planification (évite les doublons).
   */
  remote_state_snapshot_path?: string | null
  mappings: {
    /**
     * sec_* pour une rubrique, ou 'theme.colors.primary', 'navigation', 'app_identity.icon'...
     */
    blueprint_element: string
    mapping_status: 'direct' | 'approximate' | 'manual_required' | 'unsupported' | 'not_mapped'
    capability_refs?: CapabilityId[]
    chosen_alternative?: string | null
    rationale: string
    decided_by?: 'rule' | 'agent' | 'human'
  }[]
  operations: {
    op_id: SyncOperationId
    order: number
    depends_on?: SyncOperationId[]
    capability_ref: CapabilityId
    tool_name: string
    operation_type: 'read' | 'create' | 'update' | 'upload_asset' | 'other'
    /**
     * Validés contre capability.input_schema avant exécution.
     */
    arguments: {}
    arguments_valid?: boolean | null
    idempotency_key: string
    target_element: string
    expected_effect: string
    status:
      | 'planned'
      | 'approved'
      | 'executing'
      | 'executed'
      | 'verified'
      | 'failed'
      | 'skipped'
      | 'rolled_back_manually'
    result?: {
      remote_id?: string | null
      response_path?: string | null
      error_code?: string | null
      error_message?: string | null
      executed_at?: string | null
      verified_at?: string | null
      verification_note?: string | null
    } | null
  }[]
  /**
   * blueprint_element → identifiant GoodBarber retourné.
   */
  remote_id_map?: {
    [k: string]: string | undefined
  }
  manual_checklist: {
    task: string
    reason: string
    blueprint_element?: string | null
    done: boolean
    estimated_minutes?: number | null
  }[]
  /**
   * Diff lisible calculé par le service contre le snapshot distant (lecture avant écriture) : ce qui sera créé, mis à jour, laissé inchangé ou fait à la main.
   */
  diff?: {
    summary: {
      create: number
      update: number
      unchanged: number
      manual: number
    }
    entries: {
      blueprint_element: string | null
      change: 'create' | 'update' | 'unchanged' | 'manual'
      label: string
      before?: string | null
      after?: string | null
      op_refs?: SyncOperationId[]
    }[]
  } | null
  /**
   * Opérations proposées par l'agent sync_mapper et rejetées par le service (capacité inconnue ou non autorisée, arguments invalides, suppression/publication…) : tracées, jamais corrigées ni exécutées.
   */
  rejected_proposals?: {
    target_element: string
    capability_id: string | null
    reason: string
  }[]
  approval?: {
    validation_decision_ref: ValidationDecisionId
  } | null
  preview?: {
    preview_url?: string | null
    screenshot_paths?: string[]
    captured_at?: string | null
  } | null
}
