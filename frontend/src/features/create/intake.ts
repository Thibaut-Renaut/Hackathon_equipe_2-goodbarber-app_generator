/**
 * Formulaire client de /generate → saisie `project-intake` (fonctions pures, testées).
 *
 * Correspondance (validée par l'équipe, P10D) :
 * - Name → `entity_name` ; Description → `description` ;
 * - Website et Other references → `urls`, **le site web en premier quand il est renseigné** (`urls[0]`).
 *   Le champ `references` du schéma n'est pas utilisé. Convention documentée pour le backend :
 *   frontend/docs/EVENTS_CONTRACT.md, section « Saisie du projet ».
 * - Valide = au moins un nom ou une URL (règle `anyOf` du schéma) **et une description** d'au moins
 *   MIN_DESCRIPTION caractères (P10G : le sujet du hackathon la compte parmi les entrées du client).
 * - `project_id` et `created_at` sont attribués par le backend (jamais par le client).
 * - Champs non montrés au client : valeurs par défaut de INTAKE_DEFAULTS ci-dessous.
 */
import type { ProjectIntake } from '../../types/generated'

/** Valeurs des champs de `project-intake` non montrés au client. */
export const INTAKE_DEFAULTS = {
  /** Vrais appels (le mode replay ne sert qu'aux démonstrations rejouées). */
  mode: 'live',
  /** Une seule validation humaine, avant toute écriture dans GoodBarber (ADR-023). */
  autonomy: 'review_before_sync',
  /** Profil de limites court, adapté à une démonstration. */
  limits_profile: 'demo',
} as const satisfies Pick<ProjectIntake['run_settings'], 'mode' | 'autonomy' | 'limits_profile'>

/** Limites du schéma `project-intake`. */
export const INTAKE_LIMITS = { maxUrls: 20, maxDescription: 4000 } as const
/** Le site web occupe une place de `urls` : il reste 19 références au plus. */
export const MAX_REFERENCES = INTAKE_LIMITS.maxUrls - 1
/** Longueur minimale de la description (P10G) : quelques mots suffisent à orienter la recherche. */
export const MIN_DESCRIPTION = 20

export interface IntakeForm {
  name: string
  description: string
  website: string
  references: string[]
}

export const EMPTY_FORM: IntakeForm = { name: '', description: '', website: '', references: [''] }

export interface IntakeErrors {
  /** Erreur commune « au moins un nom ou un lien ». */
  form?: string
  description?: string
  website?: string
  /** Erreur par ligne de référence (même index que `references`). */
  references: (string | undefined)[]
}

/** Corps envoyé à `POST /api/projects` : `project-intake` sans `project_id` ni `created_at`. */
export type IntakeRequest = Omit<ProjectIntake, 'project_id' | 'created_at'>

/**
 * Normalise une adresse saisie : espaces retirés, `https://` ajouté si aucun protocole n'est donné.
 * Renvoie null si l'adresse n'est pas un lien web valable (http ou https, nom de domaine avec un point).
 */
export function normalizeUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value || /\s/.test(value)) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (!url.hostname.includes('.') || url.hostname.startsWith('.') || url.hostname.endsWith('.')) return null
  return url.href
}

const INVALID_URL = 'Saisissez une adresse web valide.'

/** Erreurs du formulaire (aucune clé `form`, `description`, `website` et références vides si tout est valable). */
export function validateIntake(form: IntakeForm): IntakeErrors {
  const errors: IntakeErrors = { references: form.references.map(() => undefined) }
  const seen = new Set<string>()

  const website = form.website.trim()
  if (website) {
    const url = normalizeUrl(website)
    if (!url) errors.website = INVALID_URL
    else seen.add(url)
  }

  form.references.forEach((raw, index) => {
    if (!raw.trim()) return
    const url = normalizeUrl(raw)
    if (!url) errors.references[index] = INVALID_URL
    else if (seen.has(url)) errors.references[index] = 'Ce lien est déjà dans le formulaire.'
    else seen.add(url)
  })

  const description = form.description.trim()
  if (!description) errors.description = 'Dites-nous ce que fait votre activité.'
  else if (description.length < MIN_DESCRIPTION) errors.description = `Ajoutez un peu plus de détails (${MIN_DESCRIPTION} caractères minimum).`
  else if (form.description.length > INTAKE_LIMITS.maxDescription) {
    errors.description = `La description doit faire moins de ${INTAKE_LIMITS.maxDescription} caractères.`
  }

  const hasLink = Boolean(website) || form.references.some((raw) => raw.trim())
  if (!form.name.trim() && !hasLink) errors.form = 'Indiquez au moins un nom, un site web ou un lien.'

  return errors
}

export function hasErrors(errors: IntakeErrors): boolean {
  return Boolean(errors.form || errors.description || errors.website || errors.references.some(Boolean))
}

/** Saisie envoyée au backend. À n'appeler que sur un formulaire valide. */
export function buildIntakeRequest(form: IntakeForm): IntakeRequest {
  const urls: string[] = []
  const website = normalizeUrl(form.website)
  if (website) urls.push(website)
  for (const raw of form.references) {
    const url = normalizeUrl(raw)
    if (url && !urls.includes(url)) urls.push(url)
  }
  const name = form.name.trim()
  // toujours renseignée sur un formulaire valide (P10G) ; null gardé pour le type généré
  const description = form.description.trim()
  return {
    schema_version: '2.0.0',
    entity_name: name || null,
    description: description || null,
    // le type généré traduit maxItems: 20 en tuples de 0 à 20 éléments : la coupe garantit la borne
    urls: urls.slice(0, INTAKE_LIMITS.maxUrls) as IntakeRequest['urls'],
    run_settings: { ...INTAKE_DEFAULTS },
  }
}

/**
 * Ajoute aux références chaque adresse du texte qui passe la validation (mêmes règles que validateIntake :
 * adresse lisible, pas de doublon avec le site ou une autre référence, 19 au plus). Le reste est renvoyé tel quel.
 */
export function addReferences(form: IntakeForm, text: string): { references: string[]; rest: string } {
  const references = [...form.references]
  const rest: string[] = []
  for (const piece of text.split(/[\s,;]+/).filter(Boolean)) {
    const error = validateIntake({ ...form, references: [...references, piece] }).references.at(-1)
    if (!error && references.length < MAX_REFERENCES) references.push(normalizeUrl(piece) ?? piece)
    else rest.push(piece)
  }
  return { references, rest: rest.join(' ') }
}
