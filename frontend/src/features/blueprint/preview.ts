/**
 * Information de prévisualisation GoodBarber d'un run (fonctions pures).
 * Sources, d'après les schémas :
 * - événement `preview_updated` : `data.preview_url` (contrat P10C, frontend/docs/EVENTS_CONTRACT.md),
 *   `artifact_ref` facultatif vers la version du plan de synchronisation qui porte la capture ;
 * - `goodbarber-sync-plan.preview` : `preview_url`, `screenshot_paths[]`, `captured_at`.
 * Aucun champ ne dit si l'URL est intégrable : la page d'aperçu GoodBarber interdit l'iframe
 * (docs/GOODBARBER_FINDINGS.md), le Studio montre donc la capture et un lien (choix C1).
 */
import type { GoodbarberSyncPlan, WorkflowEvent } from '../../types/generated'
import { readString } from '../run/eventData'

export interface PreviewEventInfo {
  seq: number
  ts: string
  url: string | null
  /** Version du plan de synchronisation annoncée avec l'aperçu (facultatif). */
  syncPlanRef: string | null
}

export interface PreviewState {
  /** Vrai dès qu'une information de prévisualisation existe (événement ou section `preview` du plan). */
  available: boolean
  /** URL https de l'aperçu (lien temporaire ; jamais journalisée), sinon null. */
  url: string | null
  /** URL reçue mais refusée (protocole autre que https). */
  urlRejected: boolean
  screenshotCount: number
  capturedAt: string | null
  /** Horodatage du dernier `preview_updated`. */
  updatedAt: string | null
  syncStatus: GoodbarberSyncPlan['status'] | null
}

/** Seules les URL https sont proposées en lien (pas de javascript:, data:, http:). */
export function safePreviewUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

/** Dernier événement `preview_updated` du run, ou null. */
export function lastPreviewEvent(events: readonly WorkflowEvent[]): PreviewEventInfo | null {
  const event = events.findLast((candidate) => candidate.type === 'preview_updated')
  if (!event) return null
  const ref = event.artifact_ref
  return { seq: event.seq, ts: event.ts, url: readString(event, 'preview_url') ?? null, syncPlanRef: ref && ref.startsWith('goodbarber_sync_plan:') ? ref : null }
}

export function previewState(event: PreviewEventInfo | null, plan: GoodbarberSyncPlan | null | undefined): PreviewState {
  const planPreview = plan?.preview ?? null
  // l'événement est plus récent que la version du plan lue, sauf si elle a été annoncée avec lui
  const rawUrl = event?.url ?? planPreview?.preview_url ?? null
  const url = safePreviewUrl(rawUrl)
  const screenshotCount = planPreview?.screenshot_paths?.length ?? 0
  return {
    available: Boolean(event) || Boolean(planPreview?.preview_url) || screenshotCount > 0,
    url,
    urlRejected: rawUrl !== null && url === null,
    screenshotCount,
    capturedAt: planPreview?.captured_at ?? null,
    updatedAt: event?.ts ?? null,
    syncStatus: plan?.status ?? null,
  }
}
