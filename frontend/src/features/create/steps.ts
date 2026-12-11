/**
 * Formulaire de /generate en une question à la fois (P10G) : étapes, textes et règles (fonctions pures, testées).
 * Mêmes champs, même ordre et mêmes règles que le formulaire de P10D-P10F (intake.ts), plus :
 * - le nom est demandé à la première étape (la règle « un nom ou un lien » du schéma reste vérifiée par validateIntake) ;
 * - la description est obligatoire (MIN_DESCRIPTION caractères).
 */
import { addReferences, hasErrors, MAX_REFERENCES, validateIntake, type IntakeForm } from './intake'

export type StepId = 'name' | 'description' | 'website' | 'links'

export interface FormStep {
  id: StepId
  /** Question posée en grand titre ; sert aussi d'étiquette au champ. */
  title: string
  /** Libellé court du récapitulatif. */
  label: string
  /** Exemples qui défilent dans le champ vide. */
  placeholders: readonly string[]
  /** Étape facultative : Entrée sur un champ vide passe à la suite. */
  optional?: boolean
  /** Plusieurs valeurs (pastilles). */
  multiple?: boolean
  /** Précision sous le champ, quand il n'y a pas d'erreur. */
  hint?: string
  /** Attributs du champ. */
  input: { type: 'text' | 'url'; inputMode?: 'url'; autoComplete: string }
}

export const FORM_STEPS: readonly FormStep[] = [
  {
    id: 'name',
    title: 'Comment s’appelle votre app ?',
    label: 'Nom',
    placeholders: ['Corsica Ferries', 'Le Petit Café', 'Hôtel Les Jardins du Golfe', 'Yoga Studio Ajaccio'],
    input: { type: 'text', autoComplete: 'organization' },
  },
  {
    id: 'description',
    title: 'Parlez-nous de votre activité',
    label: 'Description',
    placeholders: ['Une compagnie de ferries entre la Corse et le continent', 'Un café familial, gâteaux maison et brunch', 'Un hôtel en bord de mer avec piscine et restaurant'],
    input: { type: 'text', autoComplete: 'off' },
  },
  {
    id: 'website',
    title: 'Où vous trouver en ligne ?',
    label: 'Site web',
    placeholders: ['corsica-ferries.fr', 'lepetitcafe.com', 'www.votre-activite.fr'],
    optional: true,
    hint: 'Facultatif : appuyez sur Entrée pour passer.',
    input: { type: 'url', inputMode: 'url', autoComplete: 'url' },
  },
  {
    id: 'links',
    title: 'D’autres liens ?',
    label: 'Autres liens',
    placeholders: ['instagram.com/votreactivite', 'facebook.com/votrepage', 'data.gouv.fr/datasets/…'],
    optional: true,
    multiple: true,
    hint: 'Réseaux sociaux, annuaires, données ouvertes. Appuyez sur Entrée après chaque lien.',
    input: { type: 'url', inputMode: 'url', autoComplete: 'off' },
  },
]

/** Index du récapitulatif (après la dernière question). */
export const RECAP_STEP = FORM_STEPS.length
export const RECAP_TITLE = 'Prêt à créer votre app ?'

const NAME_REQUIRED = 'Indiquez le nom de votre app ou de votre activité.'

/** Valeur du champ de l'étape (pour les liens : le texte en cours de saisie). */
export function stepValue(id: StepId, form: IntakeForm, draft: string): string {
  return id === 'links' ? draft : form[id]
}

/** Erreur de l'étape, ou undefined. Pour les liens, le texte en cours compte comme une référence. */
export function stepError(id: StepId, form: IntakeForm, draft = ''): string | undefined {
  if (id === 'name') return form.name.trim() ? undefined : NAME_REQUIRED
  const checked = id === 'links' && draft.trim() ? { ...form, references: [...form.references, draft] } : form
  const errors = validateIntake(checked)
  if (id === 'description') return errors.description
  if (id === 'website') return errors.website
  return errors.references.find(Boolean)
}

/** Formulaire complet prêt à l'envoi : chaque étape valable et règles de validateIntake respectées. */
export function formReady(form: IntakeForm): boolean {
  return firstInvalidStep(form) === null && !hasErrors(validateIntake(form))
}

/** Première étape en erreur (pour y ramener depuis le récapitulatif), ou null. */
export function firstInvalidStep(form: IntakeForm): number | null {
  const index = FORM_STEPS.findIndex((step) => stepError(step.id, form) !== undefined)
  return index === -1 ? null : index
}

/** Phrase annoncée à chaque changement d'étape. */
export function stepAnnouncement(step: number): string {
  const current = FORM_STEPS[step]
  return current ? `Étape ${step + 1} sur ${FORM_STEPS.length} : ${current.title}` : `Vérifiez vos réponses : ${RECAP_TITLE}`
}

/**
 * Liens : ajoute le texte saisi (une ou plusieurs adresses). Renvoie les références à garder, le reste (non accepté)
 * et l'erreur à afficher pour ce reste.
 */
export function commitLinks(form: IntakeForm, draft: string): { references: string[]; rest: string; error?: string } {
  const { references, rest } = addReferences(form, draft)
  if (!rest) return { references, rest }
  const error = stepError('links', { ...form, references }, rest) ?? `Vous pouvez ajouter jusqu’à ${MAX_REFERENCES} liens.`
  return { references, rest, error }
}

/** Texte court d'une réponse pour le récapitulatif. */
export function recapValue(id: StepId, form: IntakeForm): string {
  const display = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')
  if (id === 'links') return form.references.length ? form.references.map(display).join(', ') : 'Aucun'
  const value = form[id].trim()
  if (id === 'website') return value ? display(value) : 'Aucun'
  return value
}
