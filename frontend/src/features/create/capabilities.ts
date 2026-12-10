/**
 * Capacités du parcours client (/generate) qui dépendent d'un service pas encore disponible côté backend.
 *
 * emailWhenReady (P10F) : « We'll email you when it's ready » pendant une attente longue. DÉSACTIVÉ : le backend
 * n'envoie pas d'e-mail. Tant que c'est faux, la page n'affiche AUCUN champ e-mail (pas d'adresse collectée pour
 * rien, pas de promesse non tenue). Ce qu'il faudrait au front pour l'activer : frontend/docs/EVENTS_CONTRACT.md,
 * section « Prévenir par e-mail (non disponible) ».
 */
export const CLIENT_CAPABILITIES = {
  emailWhenReady: false,
} as const
