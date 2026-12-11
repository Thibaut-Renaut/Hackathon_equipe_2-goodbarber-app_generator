/**
 * Libellés français des valeurs d'énumération des schémas (workflow-event, source-registry).
 * Ce ne sont que des traductions de codes : aucun texte de décision ou de source n'est écrit ici.
 * Une valeur inconnue s'affiche telle quelle (le schéma peut évoluer avant le Studio).
 */
import type { GoodbarberSyncPlan, SourceRegistry, WorkflowEvent } from '../../types/generated'
import type { StepStatus } from './derive'

type Source = SourceRegistry['sources'][number]

export const EVENT_TYPE_LABELS: Record<WorkflowEvent['type'], string> = {
  run_started: 'Génération démarrée',
  node_started: 'Étape démarrée',
  node_completed: 'Étape terminée',
  node_failed: 'Étape en échec',
  source_discovered: 'Source découverte',
  document_stored: 'Document collecté',
  facts_extracted: 'Faits extraits',
  artifact_created: 'Artefact créé',
  decision_explained: 'Décision',
  review_required: 'Validation requise',
  review_resolved: 'Validation donnée',
  sync_operation: 'Opération GoodBarber',
  preview_updated: 'Aperçu actualisé',
  cost_update: 'Coût',
  warning: 'Avertissement',
  run_completed: 'Génération terminée',
  run_failed: 'Génération en échec',
}

export const STEP_STATUS_LABELS: Record<StepStatus, string> = {
  running: 'en cours',
  completed: 'terminé',
  failed: 'échoué',
  interrupted: 'interrompu',
  skipped: 'ignoré',
}

export const SOURCE_TYPE_LABELS: Record<Source['source_type'], string> = {
  official_website: 'Site officiel',
  social_profile: 'Réseaux sociaux',
  directory: 'Annuaires',
  press: 'Presse',
  review_platform: 'Plateformes d’avis',
  marketplace: 'Places de marché',
  booking_platform: 'Plateformes de réservation',
  open_data: 'Données ouvertes',
  public_registry: 'Registres publics',
  partner: 'Partenaires',
  other: 'Autres',
}

export const SOURCE_STATUS_LABELS: Record<Source['status'], string> = {
  discovered: 'découverte',
  qualified: 'qualifiée',
  queued: 'en file',
  crawled: 'collectée',
  partially_crawled: 'collectée en partie',
  failed: 'échec',
  blocked: 'bloquée',
  rejected: 'rejetée',
}

export const OFFICIALITY_LABELS: Record<NonNullable<Source['officiality']>, string> = {
  confirmed_official: 'officielle (confirmée)',
  likely_official: 'probablement officielle',
  third_party: 'tierce',
  unknown: 'officialité inconnue',
}

export const DISCOVERY_METHOD_LABELS: Record<Source['discovery_method'], string> = {
  user_input: 'saisie utilisateur',
  tavily: 'Tavily',
  exa: 'Exa',
  firecrawl_search: 'Firecrawl Search',
  link_from_official_site: 'lien du site officiel',
  open_data_portal: 'portail open data',
  manual: 'ajout manuel',
  other: 'autre',
}

export const ACCESS_LIMITATION_LABELS: Record<NonNullable<Source['access_limitations']>[number], string> = {
  robots_disallow: 'interdit par robots.txt',
  login_required: 'connexion requise',
  paywall: 'paywall',
  captcha: 'captcha',
  js_heavy: 'JavaScript lourd',
  rate_limited: 'limite de débit',
  terms_restrict: 'CGU restrictives',
  none_observed: 'aucune limitation observée',
}

export const ENTITY_STATUS_LABELS: Record<SourceRegistry['entity_resolution']['status'], string> = {
  confirmed: 'confirmée',
  probable: 'probable',
  ambiguous: 'ambiguë',
  unresolved: 'non résolue',
}

/** Libellé d'une valeur d'énumération, ou la valeur brute si elle est inconnue. */
export function labelOf(labels: Record<string, string>, value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined
  return labels[value] ?? value
}

/** Statuts du plan de synchronisation GoodBarber (goodbarber-sync-plan.status). */
export const SYNC_STATUS_LABELS: Record<GoodbarberSyncPlan['status'], string> = {
  draft: 'plan en brouillon',
  dry_run_ok: 'simulation réussie',
  dry_run_failed: 'simulation en échec',
  awaiting_approval: 'en attente de validation',
  approved: 'plan approuvé',
  executing: 'synchronisation en cours',
  partially_synced: 'synchronisé en partie',
  synced: 'synchronisé',
  verified: 'synchronisé et vérifié',
  failed: 'synchronisation en échec',
  aborted_ambiguous_state: 'arrêtée (état ambigu)',
}
