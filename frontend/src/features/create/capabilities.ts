/**
 * Capacités du parcours client (/generate) qui dépendent d'un service pas encore disponible côté backend.
 *
 * emailWhenReady (P10F, préparé en P10I) : « Leave your email, we'll let you know when your app is ready ».
 * DÉSACTIVÉ : le backend n'envoie pas d'e-mail. Tant que c'est faux, la page n'affiche AUCUN champ e-mail (pas
 * d'adresse collectée pour rien, pas de promesse non tenue). Ce qu'il faudrait au front pour l'activer :
 * frontend/docs/EVENTS_CONTRACT.md, section « Prévenir par e-mail (non disponible) ».
 */
export const CLIENT_CAPABILITIES = {
  emailWhenReady: false,
} as const

/**
 * Paramètres de vérification du rendu, en développement SEULEMENT (ignorés en production) :
 * - `?capabilities=email` : montre le champ e-mail, avec un envoi SIMULÉ (aucun appel réseau) ;
 * - `?qr=https://exemple.goodbarber.app` : montre le QR code de l'app avec ce lien.
 */
export interface DevPreviews {
  /** Champ e-mail visible en simulation. */
  email: boolean
  /** Lien forcé du QR code (https seulement). */
  qrUrl: string | null
}

export function devPreviews(params: URLSearchParams, dev: boolean = import.meta.env.DEV): DevPreviews {
  if (!dev) return { email: false, qrUrl: null }
  const capabilities = (params.get('capabilities') ?? '').split(',').map((value) => value.trim())
  return { email: capabilities.includes('email'), qrUrl: safeHttpsUrl(params.get('qr')) }
}

/** URL https valide, sinon null (le QR code ne porte jamais autre chose). */
export function safeHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/**
 * Champ « prévenez-moi » : caché, simulé (aucun appel réseau, aucune adresse gardée) ou réel.
 * Mode Exemples : toujours affiché, envoi simulé. Mode API : réel si `emailWhenReady`, sinon caché
 * (sauf vérification de rendu en développement, simulée).
 */
export function notifyEmailMode({ demo, enabled, devPreview }: { demo: boolean; enabled: boolean; devPreview: boolean }): 'hidden' | 'simulated' | 'live' {
  if (demo) return 'simulated'
  if (enabled) return 'live'
  return devPreview ? 'simulated' : 'hidden'
}

/** Format d'adresse e-mail accepté par le champ (vérification simple ; le backend reste juge). */
export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(value.trim()) && value.trim().length <= 254
}
