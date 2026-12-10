/**
 * Scène animée de /generate (P10E) : ce que la scène montre, en fonctions pures (testées).
 *
 * La table node → étape client reste dans clientSteps.ts (seule source de l'avancement). Ici, on ne fait que
 * traduire l'avancement en « temps » (beats) de la scène : une phrase principale, une ligne secondaire, et
 * l'ordre dans lequel les beats s'enchaînent quand les événements arrivent plus vite que l'affichage.
 *
 * Règle des chiffres (même que P10D) : la ligne secondaire ne reprend que des phrases de `clientProgress`,
 * calculées à partir des événements ; sinon une phrase générale, sans chiffre.
 */
import type { LiveSource } from '../run/derive'
import { CLIENT_STEPS, type ClientProgress, type ClientStepId } from './clientSteps'

/** Un temps de la scène : les 5 étapes client, plus la pause de validation et l'échec. */
export type SceneBeat = ClientStepId | 'review' | 'failed'

/**
 * Durée minimale d'affichage d'une phrase (ms). Modifiable par les tests de page (0 = sans attente).
 * minBeatMs : mode Exemples (file de P10E) ; liveMinBeatMs : mode API (P10F, délai de lisibilité seulement).
 */
export const SCENE_PACING = { minBeatMs: 1500, liveMinBeatMs: 600 }

/** Rang d'un beat dans l'ordre des étapes (la validation fait partie de « Building »). */
export function beatStepIndex(beat: SceneBeat): number {
  if (beat === 'review') return CLIENT_STEPS.findIndex((step) => step.id === 'building')
  if (beat === 'failed') return -1
  return CLIENT_STEPS.findIndex((step) => step.id === beat)
}

/** Beat visé par l'avancement réel du run. */
export function targetBeat(progress: ClientProgress): SceneBeat {
  if (progress.failed) return 'failed'
  if (progress.completed) return 'ready'
  if (progress.waitingReview) return 'review'
  const step = CLIENT_STEPS[progress.currentIndex]?.id ?? 'info'
  // « ready » n'est atteint qu'avec run_completed (traité plus haut)
  return step === 'ready' ? 'building' : step
}

/**
 * Beats à mettre en file pour passer de `from` à `to` : les étapes sautées sont rejouées dans l'ordre
 * (un lot d'événements peut faire passer l'avancement de « Your info » à « Building » d'un coup).
 * L'échec remplace tout ce qui reste à montrer.
 */
export function beatsBetween(from: SceneBeat, to: SceneBeat): SceneBeat[] {
  if (from === to) return []
  if (to === 'failed') return ['failed']
  const start = beatStepIndex(from)
  const end = beatStepIndex(to)
  const skipped = CLIENT_STEPS.slice(Math.max(0, start + 1), Math.max(0, end)).map((step) => step.id as SceneBeat)
  // après la validation, « Building » (opérations réelles) est toujours montré avant la suite
  if (from === 'review' && to !== 'building') skipped.unshift('building')
  return [...skipped, to]
}

export interface SceneCopy {
  headline: string
  secondary: string
}

export interface SceneCopyContext {
  /** Mode Exemples : aucune app réelle n'est créée. */
  demo: boolean
  /** Lien d'aperçu GoodBarber disponible (mode API seulement). */
  previewAvailable: boolean
}

const HEADLINES: Record<SceneBeat, string> = {
  info: 'Getting to know you',
  research: 'Looking for you online',
  design: 'Designing your app',
  building: 'Building it in GoodBarber',
  review: 'Take a look at your app',
  ready: 'Your app is ready',
  failed: 'Something went wrong',
}

const detailsOf = (progress: ClientProgress, id: ClientStepId) => progress.steps.find((step) => step.id === id)?.details ?? []

/** Phrase principale et ligne secondaire d'un beat (chiffres : seulement ceux des événements). */
export function sceneCopy(beat: SceneBeat, progress: ClientProgress, context: SceneCopyContext): SceneCopy {
  const headline = HEADLINES[beat]
  switch (beat) {
    case 'info':
      return { headline, secondary: 'Reading what you told us' }
    case 'research': {
      // la découverte la plus avancée (faits > pages > sources), hors sources écartées
      const details = detailsOf(progress, 'research').filter((detail) => !detail.startsWith('We set aside'))
      return { headline, secondary: details.at(-1) ?? 'Searching the web for your business' }
    }
    case 'design':
      return { headline, secondary: detailsOf(progress, 'design').at(-1) ?? 'Choosing your colors, fonts and sections' }
    case 'building': {
      const changes = detailsOf(progress, 'building').find((detail) => detail.startsWith('We made'))
      return { headline, secondary: changes ?? 'Setting up your sections' }
    }
    case 'review':
      return { headline, secondary: 'Nothing is created in GoodBarber until you say so.' }
    case 'ready':
      return {
        headline,
        secondary: context.demo
          ? 'This is an example: no real app was created.'
          : context.previewAvailable
            ? 'It has been created in GoodBarber.'
            : 'It has been created in GoodBarber. The preview link is not available yet.',
      }
    case 'failed':
      return { headline, secondary: 'We could not finish creating your app. Nothing was published.' }
  }
}

const SOURCE_TYPE_LABELS: Record<string, string> = {
  official_website: 'Your website',
  open_data: 'Open data',
  social: 'Social media',
  social_media: 'Social media',
  directory: 'Directory',
  press: 'Press',
  review_site: 'Reviews',
}

export interface SourceChip {
  key: string
  label: string
}

/** Pastilles de l'étape Research : domaines des sources retenues (ou leur type), dans l'ordre de découverte. */
export function sourceChips(sources: readonly LiveSource[], max = 6): SourceChip[] {
  const chips: SourceChip[] = []
  const seen = new Set<string>()
  for (const source of sources) {
    if (source.status === 'rejected') continue
    const label = source.domain?.replace(/^www\./, '') || SOURCE_TYPE_LABELS[source.sourceType ?? ''] || 'A source about you'
    if (seen.has(label)) continue
    seen.add(label)
    chips.push({ key: source.key, label })
    if (chips.length >= max) break
  }
  return chips
}

/** Ce que l'on montre en grand à l'étape « Your info » : le nom saisi, sinon le domaine du site. */
export function introName(name: string, website: string | null): string | null {
  const trimmed = name.trim()
  if (trimmed) return trimmed
  if (!website) return null
  try {
    return new URL(website).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

/** Domaine d'une adresse saisie (sans « www. »), pour le header du téléphone du formulaire (P10F) ; null si illisible. */
export function siteDomain(website: string | null): string | null {
  if (!website) return null
  try {
    const host = new URL(website).hostname.replace(/^www\./, '')
    return host.includes('.') ? host : null
  } catch {
    return null
  }
}
