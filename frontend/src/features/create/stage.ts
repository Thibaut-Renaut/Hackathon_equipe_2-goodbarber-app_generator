/** Réglages d'affichage de /generate (P10F-P10G), modifiables par les tests. */

/** Formulaire en une question à la fois (P10G). */
export const ONE_STEP = {
  /** Un tour complet du cylindre d'apps en fond (s). */
  cylinderTurnS: 40,
  /** Un exemple du champ toutes les ~3 s. */
  placeholderMs: 3000,
  /** Effacement du texte validé : fondu et léger glissement vers le haut (ms). */
  leaveMs: 200,
}

/** Attente au-delà de laquelle un message calme rassure (ms). */
export const LONG_WAIT = { afterMs: 60_000 }

/** Identifiants des transitions d'élément partagé (pastilles → téléphone, phrase → accueil). */
export const LAYOUT_IDS = {
  swatch: (role: string) => `gb-swatch-${role}`,
  headline: 'gb-headline',
  /** Vignette d'image → son emplacement dans le téléphone (P10G). */
  image: (key: string) => `gb-image-${key}`,
}
