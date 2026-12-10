import type { WorkflowEvent } from '../../types/generated'

/**
 * Lecture tolérante des clés de `workflow-event.data` (contrat : frontend/docs/EVENTS_CONTRACT.md).
 * Le schéma ne fixe pas ces clés : on distingue toujours
 * - `undefined` : clé absente ou de mauvais type → « non communiqué » ;
 * - `null` : valeur explicitement inconnue (ex. coût non calculé).
 */

export function readNumber(event: WorkflowEvent, key: string): number | null | undefined {
  const data = event.data
  if (!data || !(key in data)) return undefined
  const value = data[key]
  if (value === null) return null
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function readString(event: WorkflowEvent, key: string): string | undefined {
  const value = event.data?.[key]
  return typeof value === 'string' && value !== '' ? value : undefined
}
