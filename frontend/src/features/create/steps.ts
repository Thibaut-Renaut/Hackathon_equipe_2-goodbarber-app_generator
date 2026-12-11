/**
 * Formulaire de /generate en une question à la fois (P10G) : étapes, textes et règles (fonctions pures, testées).
 * Mêmes champs, même ordre et mêmes règles que le formulaire de P10D-P10F (intake.ts), plus :
 * - le nom est demandé à la première étape (la règle « un nom ou un lien » du schéma reste vérifiée par validateIntake) ;
 * - la description est obligatoire (MIN_DESCRIPTION caractères).
 */
import { COPY } from './copy'
import { addReferences, hasErrors, MAX_REFERENCES, validateIntake, type IntakeForm } from './intake'

const TEXT = COPY.form.steps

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
    title: TEXT.name.title,
    label: TEXT.name.label,
    placeholders: TEXT.name.placeholders,
    input: { type: 'text', autoComplete: 'organization' },
  },
  {
    id: 'description',
    title: TEXT.description.title,
    label: TEXT.description.label,
    placeholders: TEXT.description.placeholders,
    input: { type: 'text', autoComplete: 'off' },
  },
  {
    id: 'website',
    title: TEXT.website.title,
    label: TEXT.website.label,
    placeholders: TEXT.website.placeholders,
    optional: true,
    hint: TEXT.website.hint,
    input: { type: 'url', inputMode: 'url', autoComplete: 'url' },
  },
  {
    id: 'links',
    title: TEXT.links.title,
    label: TEXT.links.label,
    placeholders: TEXT.links.placeholders,
    optional: true,
    multiple: true,
    hint: TEXT.links.hint,
    input: { type: 'url', inputMode: 'url', autoComplete: 'off' },
  },
]

/** Index du récapitulatif (après la dernière question). */
export const RECAP_STEP = FORM_STEPS.length
export const RECAP_TITLE = COPY.form.recapTitle

const NAME_REQUIRED = COPY.form.errors.nameRequired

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
  return current
    ? COPY.form.stepAnnouncement(step + 1, FORM_STEPS.length, current.title)
    : COPY.form.recapAnnouncement(RECAP_TITLE)
}

/**
 * Liens : ajoute le texte saisi (une ou plusieurs adresses). Renvoie les références à garder, le reste (non accepté)
 * et l'erreur à afficher pour ce reste.
 */
export function commitLinks(form: IntakeForm, draft: string): { references: string[]; rest: string; error?: string } {
  const { references, rest } = addReferences(form, draft)
  if (!rest) return { references, rest }
  const error = stepError('links', { ...form, references }, rest) ?? COPY.form.errors.tooManyLinks(MAX_REFERENCES)
  return { references, rest, error }
}

/** Texte court d'une réponse pour le récapitulatif. */
export function recapValue(id: StepId, form: IntakeForm): string {
  const display = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')
  if (id === 'links') return form.references.length ? form.references.map(display).join(', ') : COPY.form.recapNone
  const value = form[id].trim()
  if (id === 'website') return value ? display(value) : COPY.form.recapNone
  return value
}
