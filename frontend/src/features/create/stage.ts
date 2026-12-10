/** Réglages d'affichage de /generate (P10F), modifiables par les tests. */

/** Téléphone du formulaire. */
export const FORM_PHONE = {
  /** Une capture du carrousel toutes les ~3 s. */
  intervalMs: 3000,
  /** Inclinaison maximale (degrés) ; la mission fixe ≤ 8°. */
  maxTiltDeg: 6,
}

/** Attente au-delà de laquelle un message calme rassure (ms). */
export const LONG_WAIT = { afterMs: 60_000 }

/** Identifiants des transitions d'élément partagé (pastilles → téléphone, phrase → accueil). */
export const LAYOUT_IDS = {
  swatch: (role: string) => `gb-swatch-${role}`,
  headline: 'gb-headline',
}
