/** Formats d'affichage partagés par les composants du run (français). */

export const NOT_PROVIDED = 'non communiqué'
export const NOT_COMPUTED = 'non calculé'

/** 390000 → « 6 min 30 s » ; 1500 → « 1,5 s » ; null/undefined → « non communiqué ». */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return NOT_PROVIDED
  if (ms === 0) return '0 s'
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 10_000) return `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`
  const totalSeconds = Math.round(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const parts: string[] = []
  if (hours) parts.push(`${hours} h`)
  if (minutes) parts.push(`${minutes} min`)
  if (seconds || parts.length === 0) parts.push(`${seconds} s`)
  return parts.join(' ')
}

/**
 * Coût en dollars. `null` = coût inconnu (prix absent de config/pricing.json, ADR-038) → « non calculé »,
 * jamais 0. `undefined` = information absente → « non communiqué ».
 */
export function formatUsd(value: number | null | undefined): string {
  if (value === undefined) return NOT_PROVIDED
  if (value === null || !Number.isFinite(value)) return NOT_COMPUTED
  return value.toLocaleString('fr-FR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })
}

export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NOT_PROVIDED
  return value.toLocaleString('fr-FR')
}

/** Heure d'un horodatage ISO, à la seconde (fuseau local, ou celui donné). */
export function formatClock(ts: string | null | undefined, timeZone?: string): string {
  if (!ts) return '—'
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone })
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NOT_PROVIDED
  return `${Math.round(value * 100)} %`
}
